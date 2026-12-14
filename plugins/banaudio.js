const U = require('../lib/utils');
const { obtenerStickerMessage, obtenerAudioSticker, leerAudioSha, leerAudioSticker } = require('../lib/audiosticker');
const StickerBans = require('../lib/stickerbans');
const AudioFp = require('../lib/audiofp');

// Banea solo el audio (no la imagen/video del sticker). Responde a un sticker con sonido o a un audio.
module.exports = {
  name: 'banaudio',
  privado: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, isAdmin, args, reply }) => {
    const owner = U.isBotOwner(senderJid, senderPn);
    if (!owner && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o owners pueden banear audios.' });
    const global = owner && (args || []).some(a => ['global', 'community', 'com'].includes(a.toLowerCase()));
    if (!groupJid.endsWith('@g.us') && !global) return reply({ text: 'En privado solo puedes banear globalmente: usa *!banaudio global*.' });
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;

    let audioSha = null;
    let huella = null;
    const audio = obtenerAudioSticker(q) || q?.audioMessage || null;
    const sticker = obtenerStickerMessage(q);
    try {
      if (audio?.fileSha256) {
        audioSha = U.hashToHex(audio.fileSha256);
        huella = await AudioFp.huellaDeMedia(audio);
      } else if (sticker?.fileSha256) {
        // La copia citada casi nunca trae el audio: se usa el guardado al llegar el sticker
        const fileSha = U.hashToHex(sticker.fileSha256);
        audioSha = leerAudioSha(fileSha);
        const guardado = leerAudioSticker(fileSha);
        if (guardado) huella = await AudioFp.huellaDeAudio(guardado.ogg);
      }
    } catch (e) { console.error('[BANAUDIO-HUELLA]', e.message); }

    if (!audioSha) return reply({ text: 'Responde a un sticker con sonido o a un audio con !banaudio' });

    const hashes = [audioSha];
    if (huella?.length) {
      AudioFp.guardarHuella(audioSha, huella);
      hashes.push(`fp:${audioSha}`);
    }
    if (global) StickerBans.banearGlobal(hashes, true);
    else StickerBans.banearGrupo(groupJid, hashes, true);

    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    if (ctx?.stanzaId) {
      const esBot = U.userNum(ctx.participant) === U.userNum(sock.user?.id);
      await sock.sendMessage(groupJid, {
        delete: { remoteJid: groupJid, fromMe: esBot, id: ctx.stanzaId, participant: ctx.participant },
      }).catch(e => console.error('[BANAUDIO-DELETE]', e.message));
    }
    const alcance = global ? 'en todos los grupos (comunidad)' : 'en este grupo';
    return reply({ text: `🔇 Audio baneado ${alcance}${huella?.length ? '' : ' (sin huella: solo se detectará el mismo archivo)'}.` });
  },
};
