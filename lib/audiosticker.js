const fs = require('fs');
const path = require('path');
const { prepareWAMessageMedia, generateWAMessageFromContent, proto, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');

const MIME_AUDIO = 'audio/ogg; codecs=opus';

function leerVarint(buf, pos) {
  let valor = 0;
  let multiplicador = 1;
  let byte;
  do {
    byte = buf[pos++];
    valor += (byte & 0x7f) * multiplicador;
    multiplicador *= 128;
  } while (byte & 0x80);
  return { valor, pos };
}

// Devuelve los bytes del campo `numero` de primer nivel (último aparecido) o null
function extraerCampo(buf, numero) {
  let pos = 0;
  let hallado = null;
  while (pos < buf.length) {
    const etiqueta = leerVarint(buf, pos);
    pos = etiqueta.pos;
    const numeroCampo = Math.floor(etiqueta.valor / 8);
    const tipo = etiqueta.valor % 8;
    if (tipo === 2) {
      const longitud = leerVarint(buf, pos);
      pos = longitud.pos;
      if (numeroCampo === numero) hallado = buf.subarray(pos, pos + longitud.valor);
      pos += longitud.valor;
    } else if (tipo === 0) {
      pos = leerVarint(buf, pos).pos;
    } else if (tipo === 1) {
      pos += 8;
    } else if (tipo === 5) {
      pos += 4;
    } else {
      break;
    }
  }
  return hallado;
}

// Baileys rc14 no conoce estos campos: se añaden al codificar y se leen a mano al decodificar.
// StickerMessage.audioMessage = campo 26; Message.audioStickerMessage = campo 134 (FutureProofMessage).
function parchearDecode(Tipo, numeroCampo, nombreCampo, Subtipo) {
  const decodificarOriginal = Tipo.decode;
  Tipo.decode = function (reader, length, error) {
    const bytes = reader instanceof Uint8Array
      ? reader
      : reader.buf.subarray(reader.pos, length === undefined ? reader.len : reader.pos + length);
    const mensaje = decodificarOriginal.call(this, reader, length, error);
    const crudo = extraerCampo(bytes, numeroCampo);
    if (crudo) mensaje[nombreCampo] = Subtipo.decode(crudo);
    return mensaje;
  };
}

function parchearProto() {
  const M = proto.Message;
  if (M.__audioStickerPatched) return;

  const codificarSticker = M.StickerMessage.encode;
  M.StickerMessage.encode = function (mensaje, writer) {
    const w = codificarSticker.call(this, mensaje, writer);
    if (mensaje?.audioMessage) M.AudioMessage.encode(mensaje.audioMessage, w.uint32(210).fork()).ldelim();
    return w;
  };

  const codificarMensaje = M.encode;
  M.encode = function (mensaje, writer) {
    const w = codificarMensaje.call(this, mensaje, writer);
    if (mensaje?.audioStickerMessage) M.FutureProofMessage.encode(mensaje.audioStickerMessage, w.uint32(1074).fork()).ldelim();
    return w;
  };

  parchearDecode(M.StickerMessage, 26, 'audioMessage', M.AudioMessage);
  parchearDecode(M, 134, 'audioStickerMessage', M.FutureProofMessage);

  M.__audioStickerPatched = true;
}

// Acepta un message completo o un quotedMessage; devuelve el StickerMessage (con o sin audio)
function obtenerStickerMessage(mensaje) {
  return mensaje?.audioStickerMessage?.message?.stickerMessage || mensaje?.stickerMessage || null;
}

function obtenerAudioSticker(mensaje) {
  return obtenerStickerMessage(mensaje)?.audioMessage || null;
}

function esWebpAnimado(buf) {
  return buf.length > 20 && buf.toString('ascii', 12, 16) === 'VP8X' && (buf[20] & 0x02) !== 0;
}

async function enviarStickerConAudio(sock, groupJid, quoted, webp, ogg, seconds, animado) {
  parchearProto();
  const opts = { upload: sock.waUploadToServer };
  const st = await prepareWAMessageMedia({ sticker: webp }, opts);
  const au = await prepareWAMessageMedia({ audio: ogg, mimetype: MIME_AUDIO, ptt: false }, opts);
  const stickerMessage = {
    ...st.stickerMessage,
    mimetype: 'image/webp',
    width: 512,
    height: 512,
    isAnimated: animado,
    audioMessage: {
      ...au.audioMessage,
      mimetype: MIME_AUDIO,
      ptt: false,
      seconds,
    },
  };
  const waMsg = generateWAMessageFromContent(
    groupJid,
    { audioStickerMessage: { message: { stickerMessage } } },
    { userJid: sock.user.id, quoted }
  );
  await sock.relayMessage(groupJid, waMsg.message, { messageId: waMsg.key.id });
}

// Busca un audioMessage en cualquier nivel del mensaje (independiente de cómo venga envuelto el sticker).
function buscarAudioProfundo(obj, profundidad = 0) {
  if (!obj || typeof obj !== 'object' || profundidad > 8) return null;
  if (obj.audioMessage?.url || obj.audioMessage?.mediaKey) return obj.audioMessage;
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const hallado = buscarAudioProfundo(v, profundidad + 1);
      if (hallado) return hallado;
    }
  }
  return null;
}

// Estructura de claves de un mensaje (sin datos binarios), para diagnóstico.
function esquema(obj, profundidad = 0) {
  if (!obj || typeof obj !== 'object' || profundidad > 4) return typeof obj;
  const salida = {};
  for (const [k, v] of Object.entries(obj)) {
    salida[k] = v instanceof Uint8Array ? 'bytes' : (v && typeof v === 'object' ? esquema(v, profundidad + 1) : typeof v);
  }
  return salida;
}

// Guarda un OGG ya generado junto a su webp (data/stickers/<hash>.ogg)
function guardarOggPorContenido(hash, ogg, seconds) {
  fs.writeFileSync(path.join(U.STICKERS_DIR, `${hash}.ogg`), ogg);
  const meta = U.loadJSON('stickerAudio.json', {});
  meta[hash] = { seconds: seconds || 1 };
  U.saveJSON('stickerAudio.json', meta);
}

// Guarda el audio de un sticker con sonido junto a su webp (data/stickers/<hash>.ogg)
async function guardarAudioSticker(hash, audioMessage) {
  const stream = await downloadContentFromMessage(audioMessage, 'audio');
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  guardarOggPorContenido(hash, Buffer.concat(chunks), audioMessage.seconds);
}

function leerAudioSticker(hash) {
  const fp = path.join(U.STICKERS_DIR, `${hash}.ogg`);
  const meta = U.loadJSON('stickerAudio.json', {})[hash];
  if (!meta || !fs.existsSync(fp)) return null;
  return { ogg: fs.readFileSync(fp), seconds: meta.seconds };
}

module.exports = {
  parchearProto,
  obtenerStickerMessage,
  obtenerAudioSticker,
  buscarAudioProfundo,
  esquema,
  guardarOggPorContenido,
  esWebpAnimado,
  enviarStickerConAudio,
  guardarAudioSticker,
  leerAudioSticker,
};
