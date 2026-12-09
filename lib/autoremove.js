const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');
const AudioSticker = require('./audiosticker');

// Stickers de autoborrado por grupo: { [groupJid]: { [fileSha | contentHash]: true } }
const porGrupo = U.loadJSON('autoRemoveStickers.json', {});

function hashesDe(stickerMsg, buffer) {
  const hashes = [U.hashToHex(stickerMsg.fileSha256)];
  if (buffer) hashes.push(U.sha256Hex(buffer));
  return hashes;
}

// Añade o quita el sticker de la lista del grupo. Devuelve 'added' o 'removed'.
function alternar(groupJid, stickerMsg, buffer) {
  const hashes = hashesDe(stickerMsg, buffer);
  const lista = porGrupo[groupJid] || {};
  const activo = hashes.some(h => lista[h]);
  if (activo) hashes.forEach(h => delete lista[h]);
  else hashes.forEach(h => { lista[h] = true; });
  porGrupo[groupJid] = lista;
  U.saveJSON('autoRemoveStickers.json', porGrupo);
  return activo ? 'removed' : 'added';
}

async function audioDelSticker(audioMessage) {
  const stream = await downloadContentFromMessage(audioMessage, 'audio');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Si el sticker está en la lista: borra el mensaje citado y el sticker, y lo reenvía sin respuesta.
// Devuelve true si el sticker fue gestionado.
async function procesar(sock, msg, groupJid) {
  const stickerMsg = AudioSticker.obtenerStickerMessage(msg.message);
  if (!stickerMsg?.fileSha256) return false;
  const lista = porGrupo[groupJid];
  if (!lista) return false;

  const fileSha = U.hashToHex(stickerMsg.fileSha256);
  const buffer = await U.downloadStickerBuffer(stickerMsg).catch(() => null);
  if (!buffer) return false;
  if (!lista[fileSha] && !lista[U.sha256Hex(buffer)]) return false;

  const ctx = stickerMsg.contextInfo || {};
  if (ctx.stanzaId) {
    const esBot = U.userNum(ctx.participant) === U.userNum(sock.user?.id);
    await sock.sendMessage(groupJid, {
      delete: { remoteJid: groupJid, fromMe: esBot, id: ctx.stanzaId, participant: ctx.participant },
    }).catch(e => console.error('[AUTOREMOVE] citado', e.message));
  }
  await sock.sendMessage(groupJid, { delete: msg.key }).catch(e => console.error('[AUTOREMOVE] sticker', e.message));

  const audio = AudioSticker.obtenerAudioSticker(msg.message);
  if (audio) {
    const ogg = await audioDelSticker(audio);
    await AudioSticker.enviarStickerConAudio(sock, groupJid, undefined, buffer, ogg, audio.seconds || 1, AudioSticker.esWebpAnimado(buffer));
  } else {
    await sock.sendMessage(groupJid, { sticker: buffer });
  }
  return true;
}

module.exports = { alternar, procesar };
