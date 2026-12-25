const { WAMessageStubType: T, generateMessageIDV2 } = require('@whiskeysockets/baileys');
const U = require('./utils');

// { comunidades: { [comunidadJid]: true }, destino: groupJid | null, grupos: { [groupJid]: true },
//   silenciados: { [groupJid]: [categoriaId] } }
const ARCHIVO = 'alertas.json';
const config = U.loadJSON(ARCHIVO, {});
config.comunidades ||= {};
config.grupos ||= {};
config.silenciados ||= {};
config.destino ??= null;

const CATEGORIAS = [
  { id: 'admins', nombre: 'Promover/degradar admins', tipos: [T.GROUP_PARTICIPANT_PROMOTE, T.GROUP_PARTICIPANT_DEMOTE] },
  { id: 'expulsiones', nombre: 'Expulsiones', tipos: [T.GROUP_PARTICIPANT_REMOVE] },
  { id: 'nombre', nombre: 'Nombre del grupo', tipos: [T.GROUP_CHANGE_SUBJECT] },
  { id: 'descripcion', nombre: 'Descripción', tipos: [T.GROUP_CHANGE_DESCRIPTION] },
  { id: 'foto', nombre: 'Foto del grupo', tipos: [T.GROUP_CHANGE_ICON] },
  { id: 'abrir-cerrar', nombre: 'Abrir/cerrar grupo', tipos: [T.GROUP_CHANGE_ANNOUNCE] },
  { id: 'ajustes', nombre: 'Editar info del grupo', tipos: [T.GROUP_CHANGE_RESTRICT] },
  { id: 'enlace', nombre: 'Enlace de invitación', tipos: [T.GROUP_CHANGE_INVITE_LINK] },
  { id: 'quien-anade', nombre: 'Quién puede añadir', tipos: [T.GROUP_MEMBER_ADD_MODE] },
  { id: 'aprobacion', nombre: 'Aprobación de nuevos miembros', tipos: [T.GROUP_MEMBERSHIP_JOIN_APPROVAL_MODE] },
];
const categoriaDe = tipo => CATEGORIAS.find(c => c.tipos.includes(tipo))?.id;

function guardar() {
  U.saveJSON(ARCHIVO, config);
}

const estaActivo = groupJid => !!config.grupos[groupJid];
function setActivo(groupJid, on) {
  if (on) config.grupos[groupJid] = true;
  else delete config.grupos[groupJid];
  guardar();
}

// Reparto de los avisos: un solo grupo de destino y las comunidades que le avisan
const reparto = () => ({ destino: config.destino || '', comunidades: Object.keys(config.comunidades).filter(c => config.comunidades[c]) });
function setDestino(groupJid) {
  config.destino = groupJid || null;
  guardar();
}
function setComunidad(comunidad, on) {
  if (on) config.comunidades[comunidad] = true;
  else delete config.comunidades[comunidad];
  guardar();
}

const silenciadas = groupJid => config.silenciados[groupJid] || [];

function alternarCategoria(groupJid, catId, silenciar) {
  const lista = new Set(silenciadas(groupJid));
  if (silenciar) lista.add(catId);
  else lista.delete(catId);
  if (lista.size) config.silenciados[groupJid] = [...lista];
  else delete config.silenciados[groupJid];
  guardar();
}

// Los stubs de participantes traen JSON con { id, phoneNumber, lid, admin }
function participantes(params = []) {
  return params.map(p => {
    let o = p;
    if (typeof p === 'string') { try { o = JSON.parse(p); } catch { return null; } }
    if (!o || typeof o !== 'object') return null;
    return o.phoneNumber || o.id ? { jid: o.phoneNumber || o.id } : null;
  }).filter(Boolean);
}

// Frase para cada cambio; grupo = nombre del grupo afectado (ya actualizado si es cambio de nombre)
function construirAviso(tipo, actor, params, grupo) {
  const A = actor ? `@${U.userNum(actor)}` : '(autor no indicado por WhatsApp)';
  const afectados = participantes(params);
  const lista = afectados.map(p => `@${U.userNum(p.jid)}`).join(', ');
  const G = `"${grupo}"`;
  const mentions = [actor, ...afectados.map(p => p.jid)].filter(Boolean);
  const t = (texto) => ({ texto, mentions });

  switch (tipo) {
    case T.GROUP_PARTICIPANT_REMOVE:
      return afectados.length ? t(`🚫 ${A} ha expulsado a ${lista} de ${G}`) : null;
    case T.GROUP_PARTICIPANT_PROMOTE:
      return afectados.length ? t(`⬆️ ${A} ha promovido a admin a ${lista} en ${G}`) : null;
    case T.GROUP_PARTICIPANT_DEMOTE:
      return afectados.length ? t(`⬇️ ${A} ha quitado admin a ${lista} en ${G}`) : null;
    case T.GROUP_CHANGE_SUBJECT:
      return t(`✏️ ${A} ha cambiado el nombre del grupo a ${G}`);
    case T.GROUP_CHANGE_DESCRIPTION:
      return t(`📝 ${A} ha ${params[0] ? 'cambiado la descripción de' : 'borrado la descripción de'} ${G}`);
    case T.GROUP_CHANGE_ANNOUNCE:
      return t(`🔒 ${A} ha ${params[0] === 'on' ? 'cerrado' : 'abierto'} ${G} (${params[0] === 'on' ? 'solo admins escriben' : 'todos escriben'})`);
    case T.GROUP_CHANGE_RESTRICT:
      return t(`⚙️ ${A} ha ${params[0] === 'on' ? 'restringido la edición de la info de' : 'permitido que todos editen la info de'} ${G}`);
    case T.GROUP_CHANGE_INVITE_LINK:
      return t(`🔗 ${A} ha restablecido el enlace de ${G}`);
    case T.GROUP_MEMBER_ADD_MODE:
      return t(`👥 ${A} ha ${params[0] === 'all_member_add' ? 'permitido que todos añadan miembros en' : 'limitado añadir miembros a admins en'} ${G}`);
    case T.GROUP_MEMBERSHIP_JOIN_APPROVAL_MODE:
      return t(`✅ ${A} ha ${params[0] === 'on' ? 'activado' : 'desactivado'} la aprobación de nuevos miembros en ${G}`);
    case T.GROUP_CHANGE_ICON:
      return t(`🖼️ ${A} ha ${params[0] ? 'cambiado la foto de' : 'quitado la foto de'} ${G}`);
    default:
      return null;
  }
}

// Llamado desde messages.upsert: avisa en el propio grupo (!alerts on) y/o en el destino (comunidad registrada)
// Destinos donde se avisa de un evento de un grupo: el propio grupo si tiene alertas, y el destino si la comunidad está activa
async function destinosDe(sock, groupJid) {
  const individual = !!config.grupos[groupJid];
  let comunidadActiva = false;
  if (config.destino && groupJid !== config.destino) {
    const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    comunidadActiva = !!comunidad && !!config.comunidades[comunidad];
  }
  return [...new Set([individual && groupJid, comunidadActiva && config.destino].filter(Boolean))];
}

async function procesar(sock, msg) {
  if (!msg.messageStubType) return false;
  const groupJid = msg.key?.remoteJid;
  if (!groupJid?.endsWith('@g.us')) return false;
  const cat = categoriaDe(msg.messageStubType);
  if (cat && silenciadas(groupJid).includes(cat)) return false;

  const destinos = await destinosDe(sock, groupJid);
  if (!destinos.length) return false;

  const actor = msg.key.participantAlt || msg.key.participant;
  const params = msg.messageStubParameters;
  console.log('[ALERTAS] stub', msg.messageStubType, groupJid, 'autor:', actor || 'ninguno');
  const meta = await sock.groupMetadata(groupJid).catch(() => null);
  const grupo = msg.messageStubType === T.GROUP_CHANGE_SUBJECT ? params[0] : (meta?.subject || groupJid);
  const aviso = construirAviso(msg.messageStubType, actor, params, grupo);
  if (!aviso) return false;

  const codigoNuevo = msg.messageStubType === T.GROUP_CHANGE_INVITE_LINK ? params?.[0] : null;
  const codigo = codigoNuevo || await sock.groupInviteCode(groupJid).catch(() => null);
  const link = codigo ? `https://chat.whatsapp.com/${codigo}` : 'sin enlace (el bot no es admin)';
  await Promise.all(destinos.map(destino => sock.sendMessage(destino, { text: `${aviso.texto}\n🔗 ${link}`, mentions: aviso.mentions })
    .catch(e => console.error('[ALERTAS]', e.message))));
  return true;
}

// Avisa en el destino que se cambió la configuración (las consultas no avisan)
async function avisarDestino(sock, groupJid, senderJid, accion) {
  if (!config.destino) return;
  const meta = await sock.groupMetadata(groupJid).catch(() => null);
  const quien = senderJid ? `@${U.userNum(senderJid)}` : 'Alguien';
  await sock.sendMessage(config.destino, {
    text: `⚙️ ${quien} ${accion} "${meta?.subject || groupJid}"`,
    mentions: senderJid ? [senderJid] : [],
  }).catch(e => console.error('[ALERTAS]', e.message));
}

// !alertsc on|off|ver|disable|enable (en un grupo de la comunidad, solo admins)
// disable/enable sin número listan las alertas de este grupo; con número las apagan o encienden
async function comandoComunidad({ sock, groupJid, senderJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  const comunidad = await U.comunidadDe(sock, groupJid);
  if (sub === 'ver') {
    return reply({ text: `Alertas de comunidad: ${comunidad && config.comunidades[comunidad] ? 'ON' : 'OFF'}\nDestino: ${config.destino || 'no configurado (usa !alerts here)'}` });
  }
  if (sub === 'disable' || sub === 'enable') {
    if (!comunidad) return reply({ text: 'Este grupo no pertenece a una comunidad.' });
    const num = parseInt(args[1], 10);
    if (!args[1]) {
      const lista = CATEGORIAS.map((c, i) => `${i + 1}. [${silenciadas(groupJid).includes(c.id) ? 'OFF' : 'ON'}] ${c.nombre}`).join('\n');
      return reply({ text: `Alertas en este grupo:\n${lista}\n\nUsa *!alertsc disable <número>* o *!alertsc enable <número>*.` });
    }
    const cat = CATEGORIAS[num - 1];
    if (!cat) return reply({ text: `Número no válido. Usa un número de 1 a ${CATEGORIAS.length}.` });
    const silenciar = sub === 'disable';
    alternarCategoria(groupJid, cat.id, silenciar);
    await avisarDestino(sock, groupJid, senderJid, `${silenciar ? 'ha desactivado' : 'ha activado'} la alerta "${cat.nombre}" en`);
    return reply({ text: `✅ Alerta "${cat.nombre}" ${silenciar ? 'desactivada' : 'activada'} en este grupo.` });
  }
  if (sub !== 'on' && sub !== 'off') {
    return reply({ text: 'Uso: *!alertsc on register*, *!alertsc off*, *!alertsc ver*, *!alertsc disable* o *!alertsc enable <número>* (desde un grupo de la comunidad).' });
  }
  if (!comunidad) return reply({ text: 'Este grupo no pertenece a una comunidad.' });
  setComunidad(comunidad, sub === 'on');
  await avisarDestino(sock, groupJid, senderJid, `${sub === 'on' ? 'ha activado' : 'ha desactivado'} las alertas de la comunidad desde`);
  return reply({ text: `✅ Alertas de comunidad ${sub === 'on' ? 'activadas' : 'desactivadas'}.` });
}

// !alerts on|off|ver: avisos de cambios en este grupo (solo admins)
// !alerts here [off]: este grupo recibe los avisos de las comunidades registradas
async function comando({ sock, groupJid, senderJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  if (sub === 'on' || sub === 'off') {
    setActivo(groupJid, sub === 'on');
    await avisarDestino(sock, groupJid, senderJid, `${sub === 'on' ? 'ha activado' : 'ha desactivado'} las alertas de este grupo en`);
    return reply({ text: `✅ Alertas de este grupo ${sub === 'on' ? 'activadas' : 'desactivadas'}.` });
  }
  if (sub === 'here') {
    setDestino(args[1]?.toLowerCase() === 'off' ? null : groupJid);
    return reply({ text: config.destino ? '✅ Aquí llegarán las alertas de las comunidades registradas.' : '✅ Destino de alertas de comunidad desactivado.' });
  }
  if (sub === 'ver') {
    return reply({ text: `Alertas de este grupo: ${config.grupos[groupJid] ? 'ON' : 'OFF'}\nDestino de comunidades: ${config.destino === groupJid ? 'este grupo' : config.destino || 'no configurado'}\nComunidades registradas: ${Object.keys(config.comunidades).length}` });
  }
  return reply({ text: 'Uso: *!alerts on/off/ver* (este grupo) o *!alerts here* / *!alerts here off* (destino de comunidades).' });
}

// Borra un mensaje moderado y reenvía una copia a los destinos de alertas (grupo con !alerts o comunidad activa).
// Con BORRADO_MODO=warn no se usa: el borrado y el #warn siguen en cada módulo.
const MODO_BORRADO = process.env.BORRADO_MODO === 'warn' ? 'warn' : 'alerta';

// Mensaje de texto con un botón "quick_reply" (mismo formato que !rw); boton = { display_text, id }
async function enviarConBoton(sock, destino, texto, mentions, boton) {
  const id = generateMessageIDV2(sock.user?.id);
  await sock.relayMessage(destino, {
    interactiveMessage: {
      body: { text: texto },
      nativeFlowMessage: { buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify(boton) }] },
      contextInfo: { mentionedJid: mentions },
    },
  }, {
    messageId: id,
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }],
    }],
  });
}

async function borrarConAlerta(sock, msg, groupJid, senderJid, motivo, boton = null) {
  await sock.sendMessage(groupJid, { delete: msg.key }).catch(e => console.error('[BORRADO]', e.message));
  const destinos = await destinosDe(sock, groupJid).catch(() => []);
  if (!destinos.length) return;
  const codigo = await sock.groupInviteCode(groupJid).catch(() => null);
  const link = codigo ? `https://chat.whatsapp.com/${codigo}` : 'sin enlace (el bot no es admin)';
  const texto = `@${U.userNum(senderJid)} ${motivo}\n🔗 ${link}`;
  await Promise.all(destinos.map(async destino => {
    await sock.sendMessage(destino, { forward: msg }).catch(e => console.error('[ALERTAS-REENVIO]', e.message));
    if (boton) return enviarConBoton(sock, destino, texto, [senderJid], boton).catch(e => console.error('[ALERTAS-BOTON]', e.message));
    await sock.sendMessage(destino, {
      text: texto,
      mentions: [senderJid],
    }).catch(e => console.error('[ALERTAS-BORRADO]', e.message));
  }));
}

module.exports = {
  CATEGORIAS, reparto, setDestino, setComunidad, silenciadas, alternarCategoria, estaActivo, setActivo, procesar, comando, comandoComunidad, construirAviso, borrarConAlerta, MODO_BORRADO,
};
