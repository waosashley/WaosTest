const U = require('../lib/utils');

// Muestra al propio remitente los datos que el bot puede ver de él vía WhatsApp (auditoría de privacidad).
// Solo consulta datos del remitente; no busca nada sobre terceros.
async function intentar(fn) {
  try { return await fn(); } catch (e) { return null; }
}

// Suscribe a la presencia del JID y espera su primera actualización (si WhatsApp la envía)
function presenciaDe(sock, jid) {
  return new Promise((resolve) => {
    let listo = false;
    const fin = (valor) => {
      if (listo) return;
      listo = true;
      sock.ev.off('presence.update', manejar);
      resolve(valor);
    };
    const manejar = ({ presences }) => {
      const p = presences?.[jid] ?? Object.values(presences || {})[0];
      if (p) fin(p);
    };
    sock.ev.on('presence.update', manejar);
    sock.presenceSubscribe(jid).catch(() => fin(null));
    setTimeout(() => fin(null), 4000);
  });
}

module.exports = {
  name: 'tu',
  aliases: ['misdatos'],
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply }) => {
    const esGrupo = groupJid?.endsWith('@g.us');
    const key = msg.key || {};
    const pushName = msg.pushName || null;
    const jidPlano = key.participant || key.remoteJid || senderJid;
    const participantAlt = key.participantAlt || null;
    const remoteJidAlt = key.remoteJidAlt || null;

    const pnRaw = senderPn || participantAlt || remoteJidAlt || (jidPlano?.endsWith('@s.whatsapp.net') ? jidPlano : null);
    const lid = jidPlano?.endsWith('@lid') ? jidPlano : (participantAlt?.endsWith('@lid') ? participantAlt : null);
    const numero = pnRaw ? pnRaw.split('@')[0].split(':')[0] : null;
    // Baileys solo añade ":N" al JID si N > 0; sin sufijo es el teléfono principal, o no se puede saber si el JID vino normalizado
    const sufijo = (jidPlano || '').match(/:(\d+)@/);
    const dispositivo = sufijo ? `vinculado (dispositivo ${sufijo[1]}, p. ej. WhatsApp Web/Desktop)` : 'teléfono principal (probable, sin sufijo)';

    const foto = await intentar(() => sock.profilePictureUrl(senderJid, 'image'));
    const estado = await intentar(() => sock.fetchStatus(senderJid));
    const estadoTexto = Array.isArray(estado) ? estado[0]?.status?.status : estado?.status;
    const negocio = await intentar(() => sock.getBusinessProfile(senderJid));
    const presencia = await presenciaDe(sock, senderJid);

    const ids = new Set([senderJid, jidPlano, lid, pnRaw, participantAlt].filter(Boolean));
    const todosGrupos = await intentar(() => sock.groupFetchAllParticipating());
    const gruposComunes = todosGrupos
      ? Object.values(todosGrupos).filter(g => g.participants?.some(x => ids.has(x.id) || ids.has(x.lid))).map(g => g.subject)
      : null;

    let grupo = null;
    if (esGrupo) {
      const meta = await intentar(() => sock.groupMetadata(groupJid));
      const p = meta?.participants?.find(x => x.id === jidPlano || x.lid === lid || x.id === participantAlt);
      grupo = meta ? {
        nombre: meta.subject,
        miembros: meta.participants?.length,
        rol: p?.admin || 'miembro',
        creadoEl: meta.creation ? new Date(meta.creation * 1000).toLocaleDateString('es-ES') : null,
      } : null;
    }

    const texto = [
      '🔎 *Lo que el bot puede ver de ti*',
      '',
      '👤 *Identidad*',
      `▸ Nombre en WhatsApp (pushName): ${pushName || 'no disponible'}`,
      `▸ Número (PN): ${numero ? '+' + numero : 'no disponible'}`,
      `▸ LID interno: ${lid || 'no disponible'}`,
      `▸ Dispositivo que envió el mensaje: ${dispositivo}`,
      `▸ Dueña del bot: ${U.isBotOwner(senderJid, senderPn, participantAlt) ? 'sí' : 'no'}`,
      '',
      '🖼️ *Perfil público*',
      `▸ Foto de perfil: ${foto ? 'visible públicamente' : 'no disponible / privada'}`,
      `▸ Estado ("info"): ${estadoTexto ? estadoTexto : 'no disponible / privado'}`,
      negocio ? `▸ Perfil de empresa: ${[negocio.category, negocio.description, negocio.website?.[0], negocio.email].filter(Boolean).join(' | ') || 'sí, sin datos'}` : null,
      '',
      '🟢 *Actividad*',
      `▸ Presencia: ${presencia?.lastKnownPresence || 'no disponible (privada o sin suscripción)'}`,
      presencia?.lastSeen ? `▸ Última conexión: ${new Date(presencia.lastSeen * 1000).toLocaleString('es-ES')}` : null,
      '',
      '👥 *Grupos donde te ve el bot*',
      gruposComunes ? `▸ ${gruposComunes.length} grupo(s)${gruposComunes.length ? ': ' + gruposComunes.slice(0, 15).join(', ') : ''}` : '▸ no disponible',
      '',
      '💬 *Chat*',
      `▸ Tipo: ${esGrupo ? 'grupo' : 'privado'}`,
      grupo ? `▸ Grupo: ${grupo.nombre} (${grupo.miembros} miembros)` : null,
      grupo ? `▸ Tu rol: ${grupo.rol}` : null,
      grupo?.creadoEl ? `▸ Grupo creado: ${grupo.creadoEl}` : null,
      '',
      '_Esto es todo lo que el bot recibe o consulta por WhatsApp sobre tu cuenta. No se busca nada en internet._',
    ].filter(l => l !== null).join('\n');

    return reply({ text: texto });
  },
};
