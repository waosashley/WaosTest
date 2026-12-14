const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const StickerTrack = require('../lib/stickertrack');
const PAUSA_MS = 300;

// Borra los stickers recientes del chat que están baneados aquí (el bot solo ve los que llegaron desde que arrancó).
module.exports = {
  name: 'borrarbaneados',
  aliases: ['delbaneados'],
  run: async ({ sock, groupJid, senderJid, senderPn, isAdmin, reply }) => {
    if (!isAdmin && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo admins del grupo o owners pueden usar esto.' });
    const borrar = [];
    for (const e of StickerTrack.obtener(groupJid)) {
      if (StickerBans.entradaEn(groupJid, e.fileSha) || (e.audioSha && StickerBans.entradaEn(groupJid, e.audioSha))) borrar.push(e);
    }
    if (!borrar.length) return reply({ text: 'No hay stickers baneados recientes en este chat.' });

    let borrados = 0;
    for (const e of borrar) {
      try {
        await sock.sendMessage(groupJid, { delete: e.key });
        borrados++;
      } catch (err) { console.error('[BORRARBANEADOS]', err.message); }
      await new Promise(r => setTimeout(r, PAUSA_MS));
    }
    StickerTrack.olvidar(groupJid, borrar.map(e => e.id));
    return reply({ text: `🗑️ Borré ${borrados} sticker${borrados === 1 ? '' : 's'} baneado${borrados === 1 ? '' : 's'} de este chat.` });
  },
};
