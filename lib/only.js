const U = require('./utils');
const AudioSticker = require('./audiosticker');

// Tipos que se pueden reenviar solo a una persona.
const TIPOS = new Set(['conversation', 'extendedTextMessage', 'stickerMessage', 'audioMessage', 'imageMessage', 'videoMessage']);
const ESPERA_MS = 3 * 60 * 1000;

const grupos = U.loadJSON('onlyGroups.json', []);   // [{ nombre, jid }] en orden de lista
const nombres = U.loadJSON('onlyNames.json', {});   // { [groupJid]: { [numero]: { jid, nombre } } }
const pendientes = new Map();                       // chat privado de la dueña → { groupJid, jid, nombre, expira }
const sesiones = new Map();                         // chat privado de la dueña → sesión abierta de !susurro (varios envíos)
const espejo = new Map();                           // id del mensaje reenviado a la dueña → { jid, nombre }
const ESPEJO_MAX = 500;

function registrarEspejo(id, datos) {
  espejo.set(id, datos);
  if (espejo.size > ESPEJO_MAX) espejo.delete(espejo.keys().next().value);
}

function hayEspejo(groupJid) {
  return [...sesiones.values()].some(s => s.groupJid === groupJid);
}

// Adjunta la cita al mensaje para que se vea como respuesta al original.
function aplicarCita(contenido, cita) {
  if (contenido.conversation !== undefined) {
    contenido.extendedTextMessage = { text: contenido.conversation };
    delete contenido.conversation;
  }
  const inner = contenido[Object.keys(contenido)[0]];
  inner.contextInfo = { ...inner.contextInfo, ...cita };
}

// Convierte un mensaje del grupo en los contenidos que se muestran en la sesión, con el nombre de quien lo envió.
async function construirEspejo(msg, nombre) {
  const m = msg.message || {};
  const sticker = AudioSticker.obtenerStickerMessage(m);
  if (sticker) {
    const contenidos = [{ text: `${nombre}:` }, { sticker: await U.downloadStickerBuffer(sticker) }];
    const audio = await AudioSticker.oggDeStickerCitado(m);
    if (audio) contenidos.push({ audio: audio.ogg, mimetype: 'audio/ogg; codecs=opus', ptt: false });
    return contenidos;
  }
  if (m.imageMessage) {
    return [{ image: await U.downloadImageBuffer(m.imageMessage), caption: `${nombre}: ${m.imageMessage.caption || ''}`.trim() }];
  }
  const texto = m.conversation ?? m.extendedTextMessage?.text;
  if (typeof texto === 'string') return [{ text: `${nombre}: ${texto}` }];
  const tipo = Object.keys(m).find(k => k !== 'messageContextInfo') || 'mensaje';
  return [{ text: `${nombre}: (${tipo})` }];
}

// Reenvía a la sesión abierta los mensajes del grupo, usando el socket principal para hablar con la dueña.
async function reenviarGrupo(principal, msg, groupJid) {
  if (!principal || msg.key.fromMe) return;
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const cita = ctx?.stanzaId ? { stanzaId: ctx.stanzaId, participant: ctx.participant, quotedMessage: ctx.quotedMessage } : null;
  for (const [chat, sesion] of [...sesiones]) {
    if (sesion.groupJid !== groupJid) continue;
    if (sesion.expira < Date.now()) {
      sesiones.delete(chat);
      await principal.sendMessage(chat, { text: '⏱️ Sesión de susurro cerrada por inactividad.' }).catch(() => {});
      continue;
    }
    const jid = U.getSenderJid(msg);
    const nombre = msg.pushName || U.userNum(jid);
    for (const contenido of await construirEspejo(msg, nombre)) {
      const aEnviar = cita && (contenido.text !== undefined || contenido.image) ? { ...contenido, contextInfo: cita } : contenido;
      const enviado = await principal.sendMessage(chat, aEnviar).catch(e => { console.error('[SUSURRO-ESPEJO]', e.message); return null; });
      if (enviado?.key?.id) registrarEspejo(enviado.key.id, { jid, nombre, cita: { stanzaId: msg.key.id, participant: msg.key.participant || jid, quotedMessage: msg.message } });
    }
  }
}


const normalizar = s => U.normalizeText(String(s)).trim();

function buscarGrupo(ref) {
  if (/^\d+$/.test(ref)) return grupos[Number(ref) - 1] || null;
  const r = normalizar(ref);
  return grupos.find(g => normalizar(g.nombre) === r) || null;
}

function listaTexto() {
  if (!grupos.length) return 'No hay grupos registrados. Escribe *!reg <nombre>* dentro de un grupo.';
  return `📋 *Grupos registrados*\n${grupos.map((g, i) => `${i + 1}. ${g.nombre}`).join('\n')}`;
}

function registrarGrupo(groupJid, nombre) {
  const n = normalizar(nombre);
  const otro = grupos.find(g => normalizar(g.nombre) === n && g.jid !== groupJid);
  if (otro) return { ok: false, error: `Ya existe un grupo llamado *${otro.nombre}*.` };
  const actual = grupos.find(g => g.jid === groupJid);
  if (actual) actual.nombre = nombre;
  else grupos.push({ nombre, jid: groupJid });
  U.saveJSON('onlyGroups.json', grupos);
  return { ok: true };
}

// Guarda el nombre que muestra cada persona al escribir en un grupo registrado, para poder buscarla por nombre.
function recordParticipant(groupJid, msg) {
  if (!msg.pushName || !grupos.some(g => g.jid === groupJid)) return;
  const jid = U.getSenderJid(msg);
  const claves = [U.userNum(jid)];
  if (msg.key.participantAlt) claves.push(U.userNum(msg.key.participantAlt));
  const tabla = nombres[groupJid] ||= {};
  let cambio = false;
  for (const k of claves) {
    if (tabla[k]?.nombre === msg.pushName && tabla[k]?.jid === jid) continue;
    tabla[k] = { jid, nombre: msg.pushName };
    cambio = true;
  }
  if (cambio) U.saveJSON('onlyNames.json', nombres);
}

// Acepta el número completo o sin prefijo de país (mínimo 7 dígitos).
const coincideNumero = (num, digitos) => digitos.length >= 7 && (num === digitos || num.endsWith(digitos));

// Indica si la cuenta de ese socket está dentro del grupo (sin socket conectado devuelve false).
async function botEnGrupo(s, groupJid) {
  if (!s?.user) return false;
  const meta = await s.groupMetadata(groupJid).catch(() => null);
  if (!meta) return false;
  const ids = [s.user.id, s.user.lid].filter(Boolean).map(U.userNum);
  return meta.participants.some(p => ids.includes(U.userNum(p.id)) || ids.includes(U.userNum(p.lid)));
}

// Busca a la persona por número, nombre o @usuario dentro del grupo.
async function resolverPersona(sock, groupJid, ref) {
  const q = normalizar(ref.replace(/^@/, ''));
  const digitos = ref.replace(/\D/g, '');
  const encontrados = new Map(); // número → { jid, nombre }

  const meta = await sock.groupMetadata(groupJid).catch(() => null);
  for (const p of meta?.participants || []) {
    const numeros = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(U.userNum);
    if (numeros.some(n => coincideNumero(n, digitos))) {
      encontrados.set(U.userNum(p.id), { jid: p.id, nombre: nombres[groupJid]?.[U.userNum(p.id)]?.nombre || U.userNum(p.id) });
    }
  }
  for (const [num, entrada] of Object.entries(nombres[groupJid] || {})) {
    const coincide = coincideNumero(num, digitos) || normalizar(entrada.nombre) === q;
    if (coincide) encontrados.set(U.userNum(entrada.jid), entrada);
  }

  if (encontrados.size === 0) {
    return { error: 'No encontré a esa persona en el grupo. Prueba con su número o nombre (debe haber escrito en el grupo después de registrarlo).' };
  }
  if (encontrados.size > 1) {
    return { error: 'Hay varias coincidencias. Usa su número de teléfono.' };
  }
  return { persona: [...encontrados.values()][0] };
}

// Convierte el mensaje privado de la dueña en contenido reenviable, sin citas ni reenvíos.
function contenidoRelay(message) {
  let m = message;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2).message;
  }
  if (!m) return null;
  const stickerConAudio = AudioSticker.obtenerStickerMessage(m);
  if (stickerConAudio) {
    return stickerConAudio.audioMessage
      ? { audioStickerMessage: { message: { stickerMessage: stickerConAudio } } }
      : { stickerMessage: stickerConAudio };
  }
  if (typeof m.conversation === 'string') return { conversation: m.conversation };
  const tipo = Object.keys(m).find(k => TIPOS.has(k));
  if (!tipo) {
    console.log('[SUSURRO-CONTENIDO] tipo no reconocido:', Object.keys(m));
    return null;
  }
  const { contextInfo, ...resto } = m[tipo];
  return { [tipo]: resto };
}

// !susurro list | stop | <grupo|número> <número>. El registro de grupos se hace dentro del grupo (ver plugins/susurro.js).
async function comandoSusurro(sock, chat, cmd, reply, yoJid, sinLimite) {
  const args = cmd.split(/\s+/).slice(1);
  const sub = (args[0] || '').toLowerCase();

  if (sub === 'list') { await reply(listaTexto()); return true; }
  if (sub === 'stop') {
    const estaba = sesiones.delete(chat);
    await reply(estaba ? '✅ Sesión de susurro cerrada.' : 'No tienes una sesión de susurro abierta.');
    return true;
  }
  if (sub === 'registrargrupo') {
    await reply('⚠️ Usa *!susurro registrargrupo <nombre>* dentro del grupo que quieres registrar.');
    return true;
  }
  const quiereSubbot = args.length >= 3 && args[args.length - 1].toLowerCase() === 'subbot';
  const refs = quiereSubbot ? args.slice(0, -1) : args;
  if (refs.length < 2) {
    await reply('⚠️ Uso: *!susurro <grupo> <número> [subbot]*, *!susurro list* o *!susurro stop*.');
    return true;
  }
  const grupo = buscarGrupo(refs[0]);
  if (!grupo) { await reply('⚠️ No existe ese grupo. Mira la lista con *!susurro list*.'); return true; }
  const Subbot = require('./subbot');
  let enviador, origen;
  if (quiereSubbot) {
    enviador = Subbot.getSock();
    if (!await botEnGrupo(enviador, grupo.jid)) {
      await reply(`⚠️ El subbot no está en *${grupo.nombre}*.`);
      return true;
    }
    origen = 'el subbot';
  } else {
    enviador = sock;
    if (!await botEnGrupo(sock, grupo.jid)) {
      await reply(`⚠️ El bot principal no está en *${grupo.nombre}*. Para enviar con el subbot usa *!susurro ${refs[0]} ${refs[1]} subbot*.`);
      return true;
    }
    origen = 'el bot principal';
  }
  let persona;
  if (normalizar(refs.slice(1).join(' ')) === 'yo') {
    persona = { jid: yoJid, nombre: 'tú' };
  } else {
    const res = await resolverPersona(enviador, grupo.jid, refs.slice(1).join(' '));
    if (res.error) { await reply(`⚠️ ${res.error}`); return true; }
    persona = res.persona;
  }
  sesiones.set(chat, { sock: enviador, groupJid: grupo.jid, grupoNombre: grupo.nombre, ...persona, sinLimite, expira: sinLimite ? Infinity : Date.now() + ESPERA_MS });
  const cierre = sinLimite ? 'No se cierra por inactividad; ciérrala con *!susurro stop*.' : 'Se cierra tras 3 minutos sin enviar o con *!susurro stop*.';
  await reply(`✉️ Sesión abierta desde ${origen}: lo que envíes llegará como susurro a *${persona.nombre}* en *${grupo.nombre}*.\n${cierre}`);
  return true;
}

async function handlePrivate(sock, msg, text) {
  const chat = msg.key.remoteJid;
  if (!U.isBotOwner(U.getSenderJid(msg), msg.key.remoteJidAlt)) return false;
  const reply = t => sock.sendMessage(chat, { text: t }, { quoted: msg }).catch(() => {});
  const cmd = U.normalizarComando(text);
  const low = cmd.toLowerCase();

  if (low === '!susurro' || low.startsWith('!susurro ')) return comandoSusurro(sock, chat, cmd, reply, msg.key.remoteJidAlt || chat, U.esPrincipalReal(U.getSenderJid(msg), msg.key.remoteJidAlt));

  const sesion = sesiones.get(chat);
  if (sesion) {
    if (sesion.expira < Date.now()) {
      sesiones.delete(chat);
      await reply('⏱️ Sesión de susurro cerrada por inactividad.');
      return true;
    }
    const citado = espejo.get(msg.message?.extendedTextMessage?.contextInfo?.stanzaId);
    if (citado && (citado.jid !== sesion.jid || citado.nombre !== sesion.nombre)) {
      sesion.jid = citado.jid;
      sesion.nombre = citado.nombre;
      await reply(`🎯 Sesión cambiada a *${citado.nombre}*.`);
    }
    const destino = sesion;
    const textoSesion = msg.message?.conversation ?? msg.message?.extendedTextMessage?.text;
    const contenido = typeof textoSesion === 'string' && textoSesion.includes('$m')
      ? { extendedTextMessage: { text: textoSesion.replaceAll('$m', '@' + U.userNum(destino.jid)), contextInfo: { mentionedJid: [destino.jid] } } }
      : contenidoRelay(msg.message);
    if (!contenido) {
      await reply('⚠️ Solo puedo enviar texto, sticker, audio, imagen o video. Escribe *!susurro stop* para salir.');
      return true;
    }
    if (citado?.cita) aplicarCita(contenido, citado.cita);
    if (!sesion.sinLimite) sesion.expira = Date.now() + ESPERA_MS;
    try {
      await U.relayPrivadoEnGrupo(sesion.sock, sesion.groupJid, destino.jid, contenido);
    } catch (e) {
      console.error('[SUSURRO-SESION]', e.message);
      await reply('❌ No pude enviarlo en el grupo.');
    }
    return true;
  }

  if (low === '!listonly') { await reply(listaTexto()); return true; }

  if (low === '!only' || low.startsWith('!only ')) {
    const args = cmd.split(/\s+/).slice(1);
    if (args.length < 2) {
      await reply({ text: '⚠️ Uso: *!only <grupo> <persona>*\nGrupo: número de *!listonly* o nombre. Persona: número, nombre o @usuario.' });
      return true;
    }
    const grupo = buscarGrupo(args[0]);
    if (!grupo) { await reply('⚠️ No existe ese grupo. Mira la lista con *!listonly*.'); return true; }
    const res = await resolverPersona(sock, grupo.jid, args.slice(1).join(' '));
    if (res.error) { await reply(`⚠️ ${res.error}`); return true; }
    pendientes.set(chat, { groupJid: grupo.jid, grupoNombre: grupo.nombre, ...res.persona, expira: Date.now() + ESPERA_MS });
    await reply(`✉️ Envía el mensaje, sticker, texto o audio que solo quieres que vea *${res.persona.nombre}* en *${grupo.nombre}*.\nEscribe *cancelar* para salir.`);
    return true;
  }

  const pend = pendientes.get(chat);
  if (!pend) return false;
  if (pend.expira < Date.now()) { pendientes.delete(chat); return false; }

  if (low === 'cancelar') {
    pendientes.delete(chat);
    await reply('❌ Envío cancelado.');
    return true;
  }

  const contenido = contenidoRelay(msg.message);
  if (!contenido) {
    await reply('⚠️ Solo puedo enviar texto, sticker, audio, imagen o video. Envía uno de esos o escribe *cancelar*.');
    return true;
  }

  pendientes.delete(chat);
  try {
    await U.relayPrivadoEnGrupo(sock, pend.groupJid, pend.jid, contenido);
    await reply(`✅ Enviado en *${pend.grupoNombre}*. Solo lo ve *${pend.nombre}*.`);
  } catch (e) {
    console.error('[ONLY]', e.message);
    await reply('❌ No pude enviarlo en el grupo.');
  }
  return true;
}

module.exports = { handlePrivate, recordParticipant, registrarGrupo, listaTexto, reenviarGrupo, hayEspejo };
