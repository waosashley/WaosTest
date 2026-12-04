const U = require('../lib/utils');
const sa = require('./sa');

const DURACION_VISUAL_TEST = 90;
const TTL_SESION = 10 * 60 * 1000;
const USO = 'Prueba de sticker animado largo (hasta 90 s). Responde a un audio con *!satest* y luego a un vídeo/foto/sticker con *!satest* (en cualquier orden). Pack | Autor opcional.';

// Sesiones propias para no mezclar con !sa
const sesiones = new Map();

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

async function audioDeVideo(buffer) {
  try {
    return await sa.convertirAOgg(buffer, '.mp4', DURACION_VISUAL_TEST);
  } catch (e) {
    return null;
  }
}

module.exports = {
  name: 'satest',
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    const clave = `${groupJid}:${senderJid}`;
    const q = U.getQuotedMedia(msg);

    try {
      if (q?.type === 'audio') {
        const raw = await sa.descargar(q.media, 'audio');
        if (!raw.length) return reply({ text: '❌ No se pudo descargar el audio citado.' });
        const { ogg, seconds } = await sa.convertirAOgg(raw, U.audioExtFromMime(q.media.mimetype), sa.DURACION_AUDIO_MAXIMA);
        const pendiente = sesionVigente(clave);
        if (pendiente?.visual) {
          sesiones.delete(clave);
          const v = pendiente.visual;
          return await sa.generarSticker({ sock, groupJid, msg, visual: v.buffer, tipo: v.type, audio: { ogg, seconds }, packname: v.packname, author: v.author, duracionVisual: DURACION_VISUAL_TEST });
        }
        guardarSesion(clave, { audio: { ogg, seconds } });
        return reply({ text: `🔊 Audio de prueba guardado (${seconds}s). Responde a un vídeo/foto/sticker con *!satest*.` });
      }

      if (!q || !['image', 'video', 'sticker'].includes(q.type)) return reply({ text: USO });

      const { packname, author } = sa.nombresDesde(args, msg);
      const visual = await sa.descargar(q.media, q.type);
      if (!visual.length) return reply({ text: '❌ No se pudo descargar el archivo citado.' });

      const pendiente = sesionVigente(clave);
      if (pendiente?.audio) {
        sesiones.delete(clave);
        return await sa.generarSticker({ sock, groupJid, msg, visual, tipo: q.type, audio: pendiente.audio, packname, author, duracionVisual: DURACION_VISUAL_TEST });
      }

      if (q.type === 'video') {
        const audio = await audioDeVideo(visual);
        if (audio) return await sa.generarSticker({ sock, groupJid, msg, visual, tipo: 'video', audio, packname, author, duracionVisual: DURACION_VISUAL_TEST });
      }

      guardarSesion(clave, { visual: { buffer: visual, type: q.type, packname, author } });
      return reply({ text: '🖼️ Contenido de prueba guardado. Responde a un audio con *!satest* para completar.' });
    } catch (e) {
      console.error('[SATEST]', e);
      return reply({ text: `❌ Error en la prueba: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
