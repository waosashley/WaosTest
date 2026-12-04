const U = require('../lib/utils');
const sa = require('./sa');

const DURACION_VISUAL_TEST = 90;

module.exports = {
  name: 'savtest',
  run: async ({ sock, msg, groupJid, args, reply }) => {
    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'video') return reply({ text: '❌ Responde a un vídeo con *!savtest*.' });

    try {
      const visual = await sa.descargar(q.media, 'video');
      if (!visual.length) return reply({ text: '❌ No se pudo descargar el vídeo citado.' });
      const audio = await sa.convertirAOgg(visual, '.mp4', DURACION_VISUAL_TEST).catch(() => null);
      if (!audio) return reply({ text: '❌ Este vídeo no tiene audio.' });
      const { packname, author } = sa.nombresDesde(args, msg);
      await sa.generarSticker({ sock, groupJid, msg, visual, tipo: 'video', audio, packname, author, duracionVisual: DURACION_VISUAL_TEST });
    } catch (e) {
      console.error('[SAVTEST]', e);
      return reply({ text: `❌ Error en la prueba: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
