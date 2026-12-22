const fs = require('fs');
const path = require('path');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');
const AudioSticker = require('./audiosticker');

// Autoborrado: { global: [entrada], [groupJid]: [entrada] } con entrada = { hashes: [fileSha, contentHash], contentHash }.
// "global" lo añade la dueña y aplica en todos los grupos; los de cada grupo los añaden admins.
const ARCHIVO = 'autoRemove.json';
const GLOBAL = 'global';
const datos = U.loadJSON(ARCHIVO, {});

const guardar = () => U.saveJSON(ARCHIVO, datos);
const hashesDe = (stickerMsg, buffer) => [U.hashToHex(stickerMsg.fileSha256), buffer ? U.sha256Hex(buffer) : null].filter(Boolean);
const coincide = (entrada, hashes) => entrada.hashes.some(h => hashes.includes(h));

function delGrupo(groupJid) {
  return datos[groupJid] || [];
}

function globales() {
  return datos[GLOBAL] || [];
}

// Lo que aplica en un grupo: globales primero, luego los del grupo
function efectivas(groupJid) {
  return [...globales(), ...delGrupo(groupJid)];
}

// Guarda el webp para poder mostrarlo en !autoremove list
function guardarWebp(contentHash, buffer) {
  if (!contentHash || !buffer) return;
  const fp = path.join(U.STICKERS_DIR, `${contentHash}.webp`);
  if (!fs.existsSync(fp)) fs.writeFileSync(fp, buffer);
}

// Añade el sticker: global (dueña) o solo en el grupo (admins). Devuelve false si ya aplica.
function agregar(groupJid, stickerMsg, buffer, global) {
  const hashes = hashesDe(stickerMsg, buffer);
  if (efectivas(groupJid).some(e => coincide(e, hashes))) return false;
  const contentHash = buffer ? U.sha256Hex(buffer) : null;
  const entrada = { hashes, contentHash };
  if (global) {
    datos[GLOBAL] = [...globales(), entrada];
    // Se quita de las listas de grupo para no duplicarlo
    for (const k of Object.keys(datos)) if (k !== GLOBAL) datos[k] = datos[k].filter(e => !coincide(e, hashes));
  } else {
    datos[groupJid] = [...delGrupo(groupJid), entrada];
  }
  guardarWebp(contentHash, buffer);
  guardar();
  return true;
}

// Quita el sticker. Los admins solo quitan los de su grupo; la global solo la quita la dueña.
// Devuelve 'ok', 'none' o 'global' (era global y quien lo pide no es la dueña).
function quitar(groupJid, stickerMsg, buffer, global) {
  const hashes = hashesDe(stickerMsg, buffer);
  if (globales().some(e => coincide(e, hashes))) {
    if (!global) return 'global';
    datos[GLOBAL] = globales().filter(e => !coincide(e, hashes));
    guardar();
    return 'ok';
  }
  const lista = delGrupo(groupJid);
  const restantes = lista.filter(e => !coincide(e, hashes));
  if (restantes.length === lista.length) return 'none';
  datos[groupJid] = restantes;
  guardar();
  return 'ok';
}

// Lista para !autoremove list: globales (marcadas) y del grupo
function listar(groupJid) {
  return [...globales().map(e => ({ ...e, global: true })), ...delGrupo(groupJid)];
}

async function audioDelSticker(audioMessage) {
  const stream = await downloadContentFromMessage(audioMessage, 'audio');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Si el sticker está en la lista que aplica al grupo: borra el mensaje citado y el sticker, y lo reenvía sin respuesta.
// Devuelve true si el sticker fue gestionado.
async function procesar(sock, msg, groupJid, descargarSticker) {
  const stickerMsg = AudioSticker.obtenerStickerMessage(msg.message);
  if (!stickerMsg?.fileSha256) return false;
  const lista = efectivas(groupJid);
  if (!lista.length) return false;

  const buffer = await (descargarSticker ? descargarSticker() : U.downloadStickerBuffer(stickerMsg));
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
