const U = require('../lib/utils');
const { obtenerStickerMessage, obtenerAudioSticker, leerAudioSha } = require('../lib/audiosticker');
const StickerBans = require('../lib/stickerbans');

// La dueña principal (y owners) quita el baneo global; los admins solo lo levantan en su grupo.
module.exports = {
  name: 'unbanaudio',
  privado: true,
  run: async ({ msg, groupJid, senderJid, senderPn, isAdmin, reply }) => {
    const global = U.esDuenaPrincipal(senderJid, senderPn);
    if (!global && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden desbanear audios.' });
    if (!groupJid.endsWith('@g.us') && !global) return reply({ text: '🔒 En privado solo puede usarlo la creadora.' });
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const audio = obtenerAudioSticker(q) || q?.audioMessage || null;
    const sticker = obtenerStickerMessage(q);
    let audioSha = audio?.fileSha256 ? U.hashToHex(audio.fileSha256) : null;
    if (!audioSha && sticker?.fileSha256) audioSha = leerAudioSha(U.hashToHex(sticker.fileSha256));
    if (!audioSha) return reply({ text: 'Responde a un sticker con sonido o a un audio con !unbanaudio' });

    const hashes = [audioSha, `fp:${audioSha}`];
    if (global) StickerBans.desbanearGlobal(hashes);
    const { quitadoDelGrupo, levantadoGlobal } = StickerBans.desbanearGrupo(groupJid, hashes);

    if (global) return reply({ text: '✅ Audio desbaneado en todos los grupos.' });
    if (levantadoGlobal) return reply({ text: '✅ Audio desbaneado en este grupo (sigue baneado globalmente en el resto).' });
    if (quitadoDelGrupo) return reply({ text: '✅ Audio desbaneado en este grupo.' });
    return reply({ text: 'ℹ️ Ese audio no estaba baneado en este grupo.' });
  },
};
