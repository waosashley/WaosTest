const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');
const AdmZip = require('adm-zip');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const Procesos = require('../lib/procesos');
const { parseTiempo } = require('./cutaudio');
const VO = require('../lib/viewonce-sticker');

const USO = 'Uso: responde a un vídeo con:\n' +
  '*!fotogramas* → te dejo elegir normal o rotoscopia\n' +
  '*!fotogramas 00:03 00:14* → solo del segundo 3 al 14\n' +
  '*!fotogramas 00:03* → desde el segundo 3 hasta el final';

function fmtTiempo(segundos) {
  const s = Math.round(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${String(m).padStart(2, '0')}:${r}`;
}

function leerFps(texto) {
  const [a, b] = String(texto || '0/1').split('/').map(Number);
  return b ? Math.round((a / b) * 100) / 100 : 0;
}

function probar(file) {
  return new Promise((resolve, reject) => {
    execFile('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { maxBuffer: 5 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(JSON.parse(out))));
  });
}

// Datos básicos del vídeo original para el info.txt
async function infoVideo(inPath) {
  const datos = await probar(inPath);
  const video = datos.streams.find(s => s.codec_type === 'video');
  const audio = datos.streams.find(s => s.codec_type === 'audio');
  const duracion = Number(datos.format.duration) || Number(video?.duration) || 0;
  return {
    duracion,
    ancho: video?.width,
    alto: video?.height,
    fps: leerFps(video?.avg_frame_rate || video?.r_frame_rate),
    codecVideo: video?.codec_name,
    codecAudio: audio?.codec_name,
    tieneAudio: !!audio,
    bytes: Number(datos.format.size) || 0,
  };
}

// Audio del tramo en Opus; null si el vídeo no tiene pista de audio
async function extraerAudio(inPath, recorte, oggPath) {
  try {
    await ff.runFFmpeg(['-i', inPath, ...recorte, '-vn', '-map', '0:a:0?', '-c:a', 'libopus', '-b:a', '64k', '-f', 'ogg', oggPath], '-', { prioridadBaja: true });
  } catch (e) {
    return null;
  }
  return fs.existsSync(oggPath) && fs.statSync(oggPath).size > 0 ? fs.readFileSync(oggPath) : null;
}

// Todos los fotogramas del tramo a su resolución original (-vsync 0 evita duplicar o descartar por fps)
async function extraerFotogramas(inPath, recorte, dirFotogramas, filtro, proceso, duracionTramo) {
  await ff.runFFmpeg([
    '-i', inPath, ...recorte,
    ...(filtro ? ['-vf', filtro] : []),
    '-vsync', '0',
    '-q:v', '2',
    path.join(dirFotogramas, 'fotograma_%05d.jpg'),
  ], '-', {
    prioridadBaja: true,
    onProgreso: s => proceso.actualizar(duracionTramo > 0 ? (s / duracionTramo) * 100 : null),
    onProceso: p => proceso.alCancelar(() => p.kill('SIGKILL')),
  });
  return fs.readdirSync(dirFotogramas).filter(f => f.endsWith('.jpg')).sort();
}

const MENU = '🎞️ *¿Qué fotogramas quieres?*\n\n' +
  '🎞️ *Normal*: todos los fotogramas del vídeo, a su resolución original. Es lo más fiel, pero son muchos archivos y pesan bastante.\n\n' +
  '🖌️ *Rotoscopia*: solo los fotogramas clave, descartando los que casi no cambian respecto al anterior. Son menos fotogramas para repasar a mano.\n\n' +
  'En ambos casos recibes el audio y un info.txt con los datos del vídeo.';

// Vídeo descargado a la espera de que el usuario elija el modo, por "grupo:usuario"
const pendientes = new Map();
const TTL = 10 * 60 * 1000;

function descartarPendiente(clave) {
  const p = pendientes.get(clave);
  if (!p) return null;
  pendientes.delete(clave);
  return p;
}

// Baileys 7.1.0 no soporta `interactive` en sendMessage: se usa relayMessage con el nodo biz, igual que menu2.js
async function enviarBotones(sock, groupJid, body) {
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: '🎞️ Fotogramas', hasMediaAttachment: false },
      body: { text: U.aPrefijo(body) },
      footer: { text: 'Válido 10 min' },
      nativeFlowMessage: {
        buttons: [
          { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '🎞️ Normal', id: '!fotogramas normal' }) },
          { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '🖌️ Rotoscopia', id: '!fotogramas rotoscopia' }) },
        ],
      },
    },
  }, {
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }],
    }],
  });
}

// Extrae y envía el zip del vídeo ya descargado (inPath) con el modo elegido
async function ejecutar({ sock, msg, groupJid, senderJid, reply }, { id, inPath, args, info, rotoscopia }) {
  const oggPath = path.join(U.TMP_DIR, `${id}_audio.ogg`);
  const dirFotogramas = path.join(U.TMP_DIR, `${id}_frames`);
  const proceso = Procesos.iniciar(rotoscopia ? 'rotoscopia' : 'fotogramas', { grupo: groupJid, usuario: senderJid, detalle: 'extrayendo fotogramas' });
  try {
    const inicio = args.length ? parseTiempo(args[0]) : 0;
    const fin = args.length === 2 ? parseTiempo(args[1]) : null;
    const finReal = fin === null ? info.duracion : Math.min(fin, info.duracion);
    const duracionTramo = finReal - inicio;
    const recorte = args.length ? ['-ss', String(inicio), '-t', String(duracionTramo)] : [];
    const tramo = args.length ? `${fmtTiempo(inicio)} – ${fmtTiempo(finReal)}` : 'completo';
    const modo = rotoscopia ? 'Rotoscopia (fotogramas clave)' : 'Normal (todos los fotogramas, resolución original)';

    await reply({ text: '🎞️ Extrayendo fotogramas...' });
    fs.mkdirSync(dirFotogramas, { recursive: true });
    const fotogramas = await extraerFotogramas(inPath, recorte, dirFotogramas, rotoscopia ? 'mpdecimate' : null, proceso, duracionTramo);
    if (!fotogramas.length) return reply({ text: '❌ No encontré fotogramas en ese tramo.' });
    const ogg = await extraerAudio(inPath, recorte, oggPath);

    const lineas = [
      '📹 Información del vídeo',
      `Duración original: ${fmtTiempo(info.duracion)}`,
      `Resolución: ${info.ancho}x${info.alto}`,
      `FPS original: ${info.fps}`,
      `Códec de vídeo: ${info.codecVideo || 'desconocido'}`,
      `Audio: ${info.tieneAudio ? `sí (${info.codecAudio})` : 'no'}`,
      `Tamaño: ${(info.bytes / (1024 * 1024)).toFixed(2)} MB`,
      '',
      '✂️ Extracción',
      `Modo: ${modo}`,
      `Tramo: ${tramo}`,
      `Duración del tramo: ${fmtTiempo(duracionTramo)}`,
      `Fotogramas: ${fotogramas.length}`,
      `Audio incluido: ${ogg ? 'sí (audio.ogg)' : 'no'}`,
    ];

    const zip = new AdmZip();
    for (const f of fotogramas) zip.addLocalFile(path.join(dirFotogramas, f), '', f);
    if (ogg) zip.addFile('audio.ogg', ogg);
    zip.addFile('info.txt', Buffer.from(lineas.join('\n'), 'utf8'));
    await sock.sendMessage(groupJid, {
      document: zip.toBuffer(),
      mimetype: 'application/zip',
      fileName: rotoscopia ? 'video_rotoscopia.zip' : 'video_fotogramas.zip',
      caption: `🎞️ ${fotogramas.length} fotogramas · ${rotoscopia ? 'rotoscopia' : 'normal'} (${tramo})`,
    }, { quoted: msg });
  } catch (e) {
    console.error('[FOTOGRAMAS]', e);
    if (proceso.cancelado) return reply({ text: '⏹ Proceso detenido.' });
    return reply({ text: '❌ No se pudieron extraer los fotogramas. ' + String(e.message || e).slice(0, 120) });
  } finally {
    proceso.terminar();
    try { fs.unlinkSync(inPath); } catch (e) {}
    try { fs.unlinkSync(oggPath); } catch (e) {}
    fs.rmSync(dirFotogramas, { force: true, recursive: true });
  }
}

module.exports = {
  name: 'fotogramas',
  public: true,
  run: async ctx => {
    const { sock, msg, groupJid, senderJid, args, reply } = ctx;
    const clave = `${groupJid}:${senderJid}`;
    const modo = (args[0] || '').toLowerCase();

    // Botón pulsado: usa el vídeo que quedó pendiente de este usuario
    if (modo === 'normal' || modo === 'rotoscopia') {
      const p = descartarPendiente(clave);
      if (!p) return reply({ text: '⏳ No hay un vídeo pendiente o ya expiró. Responde a un vídeo con *!fotogramas*.' });
      return ejecutar({ sock, msg, groupJid, senderJid, reply }, { ...p, rotoscopia: modo === 'rotoscopia' });
    }

    if (args.length > 2) return reply({ text: USO });
    const inicio = args.length ? parseTiempo(args[0]) : 0;
    const fin = args.length === 2 ? parseTiempo(args[1]) : null;
    if (inicio === null || (args.length === 2 && fin === null)) return reply({ text: USO });
    if (fin !== null && fin <= inicio) {
      return reply({ text: '⚠️ El tiempo final debe ser mayor que el inicial.' });
    }

    const esVO = VO.esCitadaViewOnce(msg);
    const q = esVO ? await VO.citado(msg, groupJid, { incluirAudio: false }) : U.getQuotedMedia(msg);
    if (esVO && !q) return reply({ text: USO }); // interruptor apagado ⇒ ignoramos el view-once
    if (q?.type !== 'video') return reply({ text: USO });

    const previo = descartarPendiente(clave);
    if (previo) fs.rmSync(previo.inPath, { force: true });

    const id = crypto.randomBytes(6).toString('hex');
    const inPath = path.join(U.TMP_DIR, `${id}_in.mp4`);
    try {
      await reply({ text: '📥 Descargando vídeo...' });
      if (q.buffer) fs.writeFileSync(inPath, q.buffer);
      else await U.downloadMediaTo(q.media, 'video', inPath);
      const info = await infoVideo(inPath);
      if (inicio >= info.duracion) {
        fs.rmSync(inPath, { force: true });
        return reply({ text: `⚠️ El tramo empieza después del final del vídeo (${fmtTiempo(info.duracion)}).` });
      }

      const entrada = { id, inPath, args, info };
      pendientes.set(clave, entrada);
      setTimeout(() => {
        if (pendientes.get(clave) !== entrada) return;
        pendientes.delete(clave);
        fs.rmSync(inPath, { force: true });
      }, TTL).unref();
      await enviarBotones(sock, groupJid, MENU);
    } catch (e) {
      console.error('[FOTOGRAMAS] descarga', e);
      fs.rmSync(inPath, { force: true });
      return reply({ text: '❌ No se pudo descargar ese vídeo. ' + String(e.message || e).slice(0, 120) });
    }
  },
};
