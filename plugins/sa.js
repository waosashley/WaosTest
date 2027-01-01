const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { esWebpAnimado, enviarStickerConAudio, guardarOggPorContenido } = require('../lib/audiosticker');
const { reemplazarExifEnWebp, metadatosPorDefecto } = require('../lib/stickermeta');
const VerUnaVez = require('../lib/verunavez');
const VOSticker = require('../lib/viewonce-sticker');

const execFileAsync = promisify(execFile);
const DURACION_MAXIMA = 10;
const DURACION_AUDIO_MAXIMA = 90;
const TTL_SESION = 10 * 60 * 1000;
const LIMITE_WEBP = 500 * 1024;
const USO = 'Uso: responde a un audio y luego a una foto, vídeo o sticker con *!sa* (en cualquier orden) para crear el sticker con sonido. Para usar el audio de un vídeo, usa *!sav*.\nPuedes añadir *Pack | Autor* al final.';

// Sesión pendiente por grupo y usuario: "grupo:usuario" -> { audio, visual, ts }
const sesiones = new Map();

function tmpPath(extension) {
  return path.join(U.TMP_DIR, `sa_${crypto.randomBytes(6).toString('hex')}${extension}`);
}

function borrar(archivos) {
  for (const f of archivos) { try { fs.unlinkSync(f); } catch (e) {} }
}

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function convertirAOgg(buffer, extension, duracionMaxima = DURACION_MAXIMA) {
  const entrada = tmpPath(extension);
  const salida = tmpPath('.ogg');
  try {
    fs.writeFileSync(entrada, buffer);
    await execFileAsync('ffmpeg', [
      '-y', '-i', entrada, '-vn', '-map', '0:a:0', '-t', String(duracionMaxima),
      '-c:a', 'libopus', '-b:a', '64k', '-vbr', 'on', '-ac', '1', '-ar', '48000',
      '-application', 'audio', '-f', 'ogg', salida,
    ]);
    const ogg = fs.readFileSync(salida);
    if (ogg.length < 200) throw new Error('Audio vacío o inválido.');
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', salida]);
    const seconds = Math.max(1, Math.min(duracionMaxima, Math.round(parseFloat(stdout) || 1)));
    return { ogg, seconds };
  } finally {
    borrar([entrada, salida]);
  }
}

async function extraerAudioDeVideo(videoBuffer) {
  try {
    return await convertirAOgg(videoBuffer, '.mp4');
  } catch (e) {
    return null;
  }
}

// Convierte imagen o vídeo a WebP de 512x512 (vídeo animado, máximo 10 s)
async function visualAWebp(buffer, esVideo, duracionMaxima = DURACION_MAXIMA) {
  const entrada = tmpPath('.bin');
  const salida = tmpPath('.webp');
  const escala = 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba';
  try {
    fs.writeFileSync(entrada, buffer);
    let webp = null;
    for (const calidad of esVideo ? [60, 40, 25] : [80]) {
      const args = esVideo
        ? ['-y', '-i', entrada, '-t', String(duracionMaxima), '-vf', `fps=15,${escala}`, '-an',
          '-c:v', 'libwebp_anim', '-loop', '0', '-quality', String(calidad), '-f', 'webp', salida]
        : ['-y', '-i', entrada, '-frames:v', '1', '-vf', escala,
          '-c:v', 'libwebp', '-quality', String(calidad), '-f', 'webp', salida];
      await execFileAsync('ffmpeg', args);
      webp = fs.readFileSync(salida);
      if (webp.length <= LIMITE_WEBP) break;
    }
    return webp;
  } finally {
    borrar([entrada, salida]);
  }
}

function limpiarNombre(texto, maximo) {
  return String(texto || '').replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maximo);
}

function sesionVigente(clave) {
  const s = sesiones.get(clave);
  if (s && Date.now() - s.ts < TTL_SESION) return s;
  sesiones.delete(clave);
  return null;
}

function guardarSesion(clave, cambios) {
  const s = sesionVigente(clave) || { audio: null, visual: null };
  Object.assign(s, cambios, { ts: Date.now() });
  sesiones.set(clave, s);
}

async function nombresDesde(args, sock, jid, msg) {
  const defecto = await metadatosPorDefecto(sock, jid, msg);
  const texto = (args || []).join(' ').trim();
  if (!texto) return defecto;
  const partes = texto.split('|');
  const packname = limpiarNombre(partes[0], 50) || defecto.packname;
  const author = partes.length > 1 ? limpiarNombre(partes.slice(1).join('|'), 50) || defecto.author : defecto.author;
  return { packname, author };
}

async function generarSticker({ sock, groupJid, msg, visual, tipo, audio, packname, author, duracionVisual = DURACION_MAXIMA }) {
  let webp;
  let animado;
  if (tipo === 'sticker') {
    webp = visual;
    animado = esWebpAnimado(visual);
  } else {
    animado = tipo === 'video';
    webp = await visualAWebp(visual, animado, duracionVisual);
  }
  const webpFinal = reemplazarExifEnWebp(webp, packname, author);
  await enviarStickerConAudio(sock, groupJid, msg, webpFinal, audio.ogg, audio.seconds, animado);
  // Respaldo local indexado por el hash del webp enviado, para que !tomp3 recupere el audio aunque no se decodifique.
  try { guardarOggPorContenido(U.sha256Hex(webpFinal), audio.ogg, audio.seconds); } catch (e) { console.error('[SA-RESPALDO]', e.message); }
}

// Usado por !sav: el audio y la imagen salen del mismo vídeo
async function crearStickerDeVideo({ sock, msg, groupJid, args, reply, q }) {
  const visual = q.buffer || await descargar(q.media, 'video');
  if (!visual.length) return reply({ text: '❌ No se pudo descargar el vídeo citado.' });
  const audio = await extraerAudioDeVideo(visual);
  if (!audio) return reply({ text: '❌ Este vídeo no tiene audio.' });
  const { packname, author } = await nombresDesde(args, sock, groupJid, msg);
  await generarSticker({ sock, groupJid, msg, visual, tipo: 'video', audio, packname, author });
}

module.exports = {
  crearStickerDeVideo,
  DURACION_AUDIO_MAXIMA,
  LIMITE_WEBP,
  convertirAOgg,
  descargar,
  nombresDesde,
  generarSticker,
  reemplazarExifEnWebp,
  tmpPath,
  borrar,
  visualAWebp,
  name: 'sa',
  public: true,
  aliases: ['stickeraudio', 'saudio'],
  run: async ({ sock, msg, groupJid, senderJid, isAdmin, args, reply }) => {
    const chat = groupJid || senderJid || msg.key?.remoteJid;

    // Interruptor: !sa viewonce on|off — aceptar o ignorar los citados de una sola vista en !s y !sa
    if ((args?.[0] || '').toLowerCase() === 'viewonce') {
      if (!isAdmin) return reply({ text: '🔒 Solo admins pueden cambiar esta opción.' });
      const op = (args[1] || '').toLowerCase();
      if (op !== 'on' && op !== 'off') {
        return reply({ text: `Uso: *!sa viewonce on|off* (ahora: ${VOSticker.activo(chat) ? 'on' : 'off'})` });
      }
      VOSticker.setActivo(chat, op === 'on');
      return reply({ text: op === 'on'
        ? '🫥 Viewonce activado: *!s* y *!sa* aceptan imágenes, vídeos y audios de una sola vista citados.'
        : '🚫 Viewonce apagado: *!s* y *!sa* ignorarán los mensajes de una sola vista.' });
    }

    const clave = `${groupJid}:${senderJid}`;
    // Los citados de una sola vista primero por la caché: el nodo citado suele venir sin URL válida.
    // Con !sa viewonce apagado, se ignoran por completo.
    const esVO = VOSticker.esCitadaViewOnce(msg);
    let q = esVO ? await VOSticker.citado(msg, chat) : null;
    if (esVO && !q) return reply({ text: USO });
    if (!q) q = U.getQuotedMedia(msg);

    try {
      if (q?.type === 'audio') {
        const raw = q.buffer || await descargar(q.media, 'audio');
        if (!raw.length) return reply({ text: '❌ No se pudo descargar el audio citado.' });
        const { ogg, seconds } = await convertirAOgg(raw, U.audioExtFromMime(q.mimetype ?? q.media?.mimetype ?? ''), DURACION_AUDIO_MAXIMA);
        const pendiente = sesionVigente(clave);
        if (pendiente?.visual) {
          sesiones.delete(clave);
          const v = pendiente.visual;
          return await generarSticker({ sock, groupJid, msg, visual: v.buffer, tipo: v.type, audio: { ogg, seconds }, packname: v.packname, author: v.author });
        }
        guardarSesion(clave, { audio: { ogg, seconds } });
        return reply({ text: `🔊 Audio guardado (${seconds}s). Responde a una foto, vídeo o sticker con *!sa*.` });
      }

      if (!q || !['image', 'video', 'sticker'].includes(q.type)) return reply({ text: USO });

      const { packname, author } = await nombresDesde(args, sock, groupJid, msg);
      const visual = q.buffer || await descargar(q.media, q.type);
      if (!visual.length) return reply({ text: '❌ No se pudo descargar el archivo citado.' });

      const pendiente = sesionVigente(clave);
      if (pendiente?.audio) {
        sesiones.delete(clave);
        return await generarSticker({ sock, groupJid, msg, visual, tipo: q.type, audio: pendiente.audio, packname, author });
      }

      if (q.type === 'video') {
        const audio = await extraerAudioDeVideo(visual);
        if (audio) return await generarSticker({ sock, groupJid, msg, visual, tipo: 'video', audio, packname, author });
      }

      guardarSesion(clave, { visual: { buffer: visual, type: q.type, packname, author } });
      return reply({ text: '🖼️ Contenido guardado. Responde a un audio con *!sa* para completar el sticker.' });
    } catch (e) {
      console.error('[SA]', e);
      return reply({ text: `❌ Error al crear el sticker con audio: ${String(e.message || e).slice(0, 120)}` });
    }
  },
};
