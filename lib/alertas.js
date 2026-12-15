const { WAMessageStubType: T } = require('@whiskeysockets/baileys');
const U = require('./utils');

// { comunidades: { [comunidadJid]: true }, destino: groupJid | null }
const ARCHIVO = 'alertas.json';
const config = U.loadJSON(ARCHIVO, {});
config.comunidades ||= {};
config.destino ??= null;

function guardar() {
  U.saveJSON(ARCHIVO, config);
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

// Llamado desde messages.upsert: reenvía al destino los cambios de grupos de comunidades registradas
async function procesar(sock, msg) {
  if (!msg.messageStubType || !config.destino) return false;
  const groupJid = msg.key?.remoteJid;
  if (!groupJid?.endsWith('@g.us') || groupJid === config.destino) return false;
  const comunidad = await U.comunidadDe(sock, groupJid);
  if (!comunidad || !config.comunidades[comunidad]) return false;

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
  await sock.sendMessage(config.destino, { text: `${aviso.texto}\n🔗 ${link}`, mentions: aviso.mentions })
    .catch(e => console.error('[ALERTAS]', e.message));
  return true;
}

// !alertsc on|off|ver (en un grupo de la comunidad, solo admins): vigila todos los grupos de la comunidad
async function comandoComunidad({ sock, groupJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  const comunidad = await U.comunidadDe(sock, groupJid);
  if (sub === 'ver') {
    return reply({ text: `Alertas de comunidad: ${comunidad && config.comunidades[comunidad] ? 'ON' : 'OFF'}\nDestino: ${config.destino || 'no configurado (usa !alerts here)'}` });
  }
  if (sub !== 'on' && sub !== 'off') {
    return reply({ text: 'Uso: *!alertsc on register* o *!alertsc off* (desde un grupo de la comunidad).' });
  }
  if (!comunidad) return reply({ text: 'Este grupo no pertenece a una comunidad.' });
  if (sub === 'on') config.comunidades[comunidad] = true;
  else delete config.comunidades[comunidad];
  guardar();
  return reply({ text: `✅ Alertas de comunidad ${sub === 'on' ? 'activadas' : 'desactivadas'}.` });
}

// !alerts here|off|ver (en el grupo de administración, solo admins): elige el destino de los avisos
async function comando({ groupJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  if (sub === 'here') {
    config.destino = groupJid;
    guardar();
    return reply({ text: '✅ Aquí llegarán las alertas de las comunidades registradas.' });
  }
  if (sub === 'off') {
    config.destino = null;
    guardar();
    return reply({ text: '✅ Alertas desactivadas.' });
  }
  if (sub === 'ver') return reply({ text: `Destino: ${config.destino === groupJid ? 'este grupo' : config.destino || 'no configurado'}\nComunidades registradas: ${Object.keys(config.comunidades).length}` });
  return reply({ text: 'Uso: *!alerts here* (elige este grupo como destino), *!alerts off* o *!alerts ver*.' });
}

module.exports = { procesar, comando, comandoComunidad, construirAviso };
