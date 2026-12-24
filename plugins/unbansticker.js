const U = require('../lib/utils');
const { obtenerStickerMessage, leerAudioSha } = require('../lib/audiosticker');
const StickerHash = require('../lib/stickerhash');
const StickerBans = require('../lib/stickerbans');
// La dueña principal (y owners) quita el baneo global; los admins solo lo levantan en su grupo.
module.exports = {
  name: 'unbansticker',
  privado: true,
  run: async ({ msg, groupJid, senderJid, senderPn, isAdmin, reply }) => {
    const global = U.esDuenaPrincipal(senderJid, senderPn);
    if (!global && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o la creadora pueden desbanear stickers.' });
    if (!groupJid.endsWith('@g.us') && !global) return reply({ text: '🔒 En privado solo puede usarlo la creadora.' });
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = obtenerStickerMessage(q);
    if (!sticker?.fileSha256) return reply({ text: 'Responde al sticker con !unbansticker' });
    const fileSha = U.hashToHex(sticker.fileSha256);
    const hashes = [fileSha];
    try {
      hashes.push(U.sha256Hex(await U.downloadStickerBuffer(sticker)));
    } catch (e) {}
    // Baneos asociados al audio: hash del archivo de sonido y huella (fp:<fileSha>)
    const audioSha = leerAudioSha(fileSha);
    if (audioSha) hashes.push(audioSha);
    hashes.push(`fp:${fileSha}`);

    if (global) StickerBans.desbanearGlobal(hashes);
    const { quitadoDelGrupo, levantadoGlobal } = StickerBans.desbanearGrupo(groupJid, hashes);
    for (const h of hashes) if (!StickerBans.estaBaneadoEnAlgunLado(h)) StickerHash.quitar(h);

    if (global) return reply({ text: '✅ Sticker desbaneado en todos los grupos.' });
    if (levantadoGlobal) return reply({ text: '✅ Sticker desbaneado en este grupo (sigue baneado globalmente en el resto).' });
    if (quitadoDelGrupo) return reply({ text: '✅ Sticker desbaneado en este grupo.' });
    return reply({ text: 'ℹ️ Ese sticker no estaba baneado en este grupo.' });
  },
};
