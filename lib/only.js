const U = require('./utils');

// Tipos que se pueden reenviar solo a una persona.
const TIPOS = new Set(['conversation', 'extendedTextMessage', 'stickerMessage', 'audioMessage', 'imageMessage', 'videoMessage']);
const ESPERA_MS = 3 * 60 * 1000;

const grupos = U.loadJSON('onlyGroups.json', []);   // [{ nombre, jid }] en orden de lista
const nombres = U.loadJSON('onlyNames.json', {});   // { [groupJid]: { [numero]: { jid, nombre } } }
const pendientes = new Map();                       // chat privado de la dueña → { groupJid, jid, nombre, expira }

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
  if (typeof m.conversation === 'string') return { conversation: m.conversation };
  const tipo = Object.keys(m).find(k => TIPOS.has(k));
  if (!tipo) return null;
  const { contextInfo, ...resto } = m[tipo];
  return { [tipo]: resto };
}

async function handlePrivate(sock, msg, text) {
  const chat = msg.key.remoteJid;
  if (!U.isBotOwner(U.getSenderJid(msg), msg.key.remoteJidAlt)) return false;
  const reply = t => sock.sendMessage(chat, { text: t }, { quoted: msg }).catch(() => {});
  const cmd = U.normalizarComando(text);
  const low = cmd.toLowerCase();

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

module.exports = { handlePrivate, recordParticipant, registrarGrupo, listaTexto };
