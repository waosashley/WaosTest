const U = require('../lib/utils');
const Only = require('../lib/only');
const Nombres = require('../lib/nombres');

// Mensaje dentro del grupo que solo ve la persona mencionada. Uso: !susurro @usuario texto
// Respondiendo a un medio (imagen, video, sticker, audio, documento) reenvía ese medio en privado.
module.exports = {
  name: 'susurro',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: 'A1' });
    const sub = commandText.replace(/^\S+\s*/, '').trim();
    if (/^registrargrupo(\s|$)/i.test(sub)) {
      const nombre = sub.replace(/^registrargrupo\s*/i, '').trim();
      if (!nombre) return reply({ text: 'Uso: !susurro registrargrupo <nombre>' });
      const r = Only.registrarGrupo(groupJid, nombre);
      return reply({ text: r.ok ? `✅ Grupo registrado como *${nombre}*.` : `⚠️ ${r.error}` });
    }
    // Sin mención de WhatsApp también vale el número escrito: @525512345678
    const escrito = /^@\+?(\d{8,15})(?=\s|$)/.exec(sub)?.[1];
    const objetivo = U.getMentionedJid(msg) || (escrito && `${escrito}@s.whatsapp.net`);
    const texto = commandText.replace(/^\S+\s*/, '').replace(/^@\S+\s*/, '').trim();
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const qStickerConAudio = ctx?.quotedMessage?.audioStickerMessage?.message?.stickerMessage;
    const citado = qStickerConAudio ? { type: 'sticker', media: qStickerConAudio } : U.getQuotedMedia(msg);
    if (!objetivo || (!texto && !citado)) return reply({ text: 'Uso: !susurro @usuario <texto> (o responde a un medio)' });
    const contenido = citado ? { [`${citado.type}Message`]: citado.media } : { extendedTextMessage: { text: texto } };
    try {
      const persona = await Nombres.enGrupo(sock, groupJid, objetivo);
      if (!persona && objetivo === `${escrito}@s.whatsapp.net`) return reply({ text: '❌ Ese número no está en el grupo.' });
      await U.relayPrivadoEnGrupo(sock, groupJid, persona || objetivo, contenido);
    } catch (e) {
      console.error('[SUSURRO]', e.message);
      return reply({ text: '❌' });
    }
    const borrar = [{ remoteJid: groupJid, fromMe: false, id: msg.key.id, participant: msg.key.participant }];
    if (citado && ctx?.stanzaId) borrar.push({ remoteJid: groupJid, fromMe: false, id: ctx.stanzaId, participant: ctx.participant });
    for (const key of borrar) await sock.sendMessage(groupJid, { delete: key }).catch(() => {});
  },
};
