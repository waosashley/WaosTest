const U = require('./utils');
const StickerBans = require('./stickerbans');
const AudioFp = require('./audiofp');

// Entrada de baneo que afecta a un audio en este grupo (por hash del archivo o por huella del sonido), o null.
async function baneoDeAudio(groupJid, audioMedia) {
  if (!audioMedia?.fileSha256) return null;
  const porHash = StickerBans.entradaEn(groupJid, U.hashToHex(audioMedia.fileSha256));
  if (porHash) return porHash;
  const fps = StickerBans.listarEn(groupJid).filter(h => h.startsWith('fp:'));
  if (!fps.length) return null;
  const huella = await AudioFp.huellaDeMedia(audioMedia);
  for (const id of fps) {
    const ref = AudioFp.leerHuella(id.slice(3));
    if (ref && AudioFp.coincide(ref, huella).match) return StickerBans.entradaEn(groupJid, id);
  }
  return null;
}

module.exports = { baneoDeAudio };
