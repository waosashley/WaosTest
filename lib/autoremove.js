const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');
const AudioSticker = require('./audiosticker');

// Stickers de autoborrado por grupo: { [groupJid]: [{ hashes: [fileSha, contentHash], contentHash }] }
const ARCHIVO = 'autoRemove.json';
const porGrupo = U.loadJSON(ARCHIVO, {});

const guardar = () => U.saveJSON(ARCHIVO, porGrupo);
const hashesDe = (stickerMsg, buffer) => [U.hashToHex(stickerMsg.fileSha256), buffer ? U.sha256Hex(buffer) : null].filter(Boolean);
const coincide = (entrada, hashes) => entrada.hashes.some(h => hashes.includes(h));

function entradasDe(groupJid) {
  return porGrupo[groupJid] || [];
}

// Guarda el webp para poder mostrarlo en !autoremove list
function guardarWebp(contentHash, buffer) {
  if (!contentHash || !buffer) return;
  const fp = path.join(U.STICKERS_DIR, `${contentHash}.webp`);
  if (!fs.existsSync(fp)) fs.writeFileSync(fp, buffer);
}

function agregar(groupJid, stickerMsg, buffer) {
  const hashes = hashesDe(stickerMsg, buffer);
  const lista = entradasDe(groupJid);
  if (lista.some(e => coincide(e, hashes))) return false;
  const contentHash = buffer ? U.sha256Hex(buffer) : null;
  porGrupo[groupJid] = [...lista, { hashes, contentHash }];
  guardarWebp(contentHash, buffer);
  guardar();
  return true;
}

// Quita las entradas de este sticker en el grupo. Devuelve cuántas quitó.
function quitar(groupJid, stickerMsg, buffer) {
  const hashes = hashesDe(stickerMsg, buffer);
  const lista = entradasDe(groupJid);
  const restantes = lista.filter(e => !coincide(e, hashes));
  const quitadas = lista.length - restantes.length;
  if (quitadas) {
    porGrupo[groupJid] = restantes;
    guardar();
  }
  return quitadas;
}

function listar(groupJid) {
  return entradasDe(groupJid);
}

async function audioDelSticker(audioMessage) {
  const stream = await downloadContentFromMessage(audioMessage, 'audio');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Si el sticker está en la lista del grupo: borra el mensaje citado y el sticker, y lo reenvía sin respuesta.
// Devuelve true si el sticker fue gestionado.
async function procesar(sock, msg, groupJid) {
  const stickerMsg = AudioSticker.obtenerStickerMessage(msg.message);
  if (!stickerMsg?.fileSha256) return false;
  const lista = entradasDe(groupJid);
  if (!lista.length) return false;

  const buffer = await U.downloadStickerBuffer(stickerMsg).catch(() => null);
  if (!buffer) return false;
  if (!lista.some(e => coincide(e, hashesDe(stickerMsg, buffer)))) return false;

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

module.exports = { agregar, quitar, listar, procesar };
