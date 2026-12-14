const U = require('../lib/utils');

// Muestra al propio remitente los datos que el bot puede ver de él vía WhatsApp (auditoría de privacidad).
// Solo consulta datos del remitente; no busca nada sobre terceros.
async function intentar(fn) {
  try { return await fn(); } catch (e) { return null; }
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
