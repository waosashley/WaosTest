const { WAMessageStubType: T } = require('@whiskeysockets/baileys');
const U = require('./utils');

// Avisos de cambios delicados del grupo, con quién lo hizo: { [groupJid]: true }
const ARCHIVO = 'alertas.json';
const config = U.loadJSON(ARCHIVO, {});

function activadas(groupJid) {
  return !!config[groupJid];
}

function cambiar(groupJid, on) {
  if (on) config[groupJid] = true;
  else delete config[groupJid];
  U.saveJSON(ARCHIVO, config);
}

// Los stubs de participantes traen JSON con { id, phoneNumber, lid, admin }
function participantes(params = []) {
  return params.map(p => {
    let o = p;
    if (typeof p === 'string') { try { o = JSON.parse(p); } catch { return null; } }
    if (!o || typeof o !== 'object') return null;
    return { jid: o.phoneNumber || o.id, ids: [o.id, o.lid, o.phoneNumber].filter(Boolean) };
  }).filter(p => p?.jid);
}

const mismoUsuario = (actor, ids) => !!actor && ids.some(id => U.userNum(id) === U.userNum(actor));

function construirAviso(tipo, actor, params) {
  const A = actor ? `@${U.userNum(actor)}` : 'WhatsApp no indicó quién';
  const afectados = participantes(params);
  const lista = afectados.map(p => `@${U.userNum(p.jid)}`).join(', ');
  const mentions = [actor, ...afectados.map(p => p.jid)].filter(Boolean);
  const texto = (t) => ({ text: t, mentions });

  switch (tipo) {
    case T.GROUP_PARTICIPANT_ADD:
    case T.GROUP_PARTICIPANT_INVITE:
      if (!afectados.length) return null;
      if (afectados.every(p => mismoUsuario(actor, p.ids))) return texto(`➕ ${lista} se unió al grupo por enlace`);
      return texto(`➕ ${A} añadió a ${lista}`);
    case T.GROUP_PARTICIPANT_REMOVE:
      if (!afectados.length) return null;
      return texto(`➖ ${A} expulsó a ${lista}`);
    case T.GROUP_PARTICIPANT_PROMOTE:
      if (!afectados.length) return null;
      return texto(`⬆️ ${A} promovió a admin a ${lista}`);
    case T.GROUP_PARTICIPANT_DEMOTE:
      if (!afectados.length) return null;
      return texto(`⬇️ ${A} degradó a ${lista}`);
    case T.GROUP_CHANGE_SUBJECT:
      return texto(`✏️ ${A} cambió el nombre del grupo a: *${params[0] || ''}*`);
    case T.GROUP_CHANGE_DESCRIPTION:
      return texto(params[0] ? `📝 ${A} cambió la descripción:\n${params[0]}` : `📝 ${A} borró la descripción`);
    case T.GROUP_CHANGE_ANNOUNCE:
      return texto(params[0] === 'on' ? `🔒 ${A} cerró el grupo (solo admins escriben)` : `🔓 ${A} abrió el grupo (todos escriben)`);
    case T.GROUP_CHANGE_RESTRICT:
      return texto(params[0] === 'on' ? `🔒 ${A} restringió la edición de la info a admins` : `🔓 ${A} permitió que todos editen la info del grupo`);
    case T.GROUP_CHANGE_INVITE_LINK:
      return texto(`🔗 ${A} restableció el enlace de invitación`);
    case T.GROUP_MEMBER_ADD_MODE:
      return texto(params[0] === 'all_member_add' ? `👥 ${A} permitió que todos añadan miembros` : `👥 ${A} limitó añadir miembros a admins`);
    case T.GROUP_MEMBERSHIP_JOIN_APPROVAL_MODE:
      return texto(params[0] === 'on' ? `✅ ${A} activó la aprobación de nuevos miembros` : `✅ ${A} desactivó la aprobación de nuevos miembros`);
    case T.GROUP_CHANGE_ICON:
      return texto(params[0] ? `🖼️ ${A} cambió la foto del grupo` : `🖼️ ${A} quitó la foto del grupo`);
    default:
      return null;
  }
}

// Llamado desde messages.upsert: procesa stubs de cambios en grupos con alertas activas
async function procesar(sock, msg) {
  if (!msg.messageStubType) return false;
  const groupJid = msg.key?.remoteJid;
  if (!groupJid?.endsWith('@g.us') || !activadas(groupJid)) return false;
  const actor = msg.key.participantAlt || msg.key.participant;
  const aviso = construirAviso(msg.messageStubType, actor, msg.messageStubParameters);
  if (!aviso) return false;
  await sock.sendMessage(groupJid, aviso).catch(e => console.error('[ALERTAS]', e.message));
  return true;
}

// Comando !alerts on/off/ver (solo admins)
async function comando({ groupJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  if (sub === 'on' || sub === 'off') {
    cambiar(groupJid, sub === 'on');
    return reply({ text: `✅ Alertas ${sub === 'on' ? 'activadas' : 'desactivadas'}.` });
  }
  if (sub === 'ver') return reply({ text: `Alertas: ${activadas(groupJid) ? 'ON' : 'OFF'}` });
  return reply({ text: 'Uso: *!alerts on/off* o *!alerts ver*.\nAvisa quién promueve, degrada, añade, expulsa o cambia los ajustes del grupo.' });
}

module.exports = { activadas, cambiar, procesar, comando, construirAviso };
