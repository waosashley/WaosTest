const { consultar, PALABRAS_PROHIBIDAS: PROHIBIDAS } = require('../lib/stellarwa');

const MAX_INTENTOS = 3;

// Elige videos al azar; si WhatsApp no puede descargar uno, prueba con otro
module.exports = {
  name: 'pinvideo',
  public: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query) return;
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const { json } = await consultar('/search/pinterestvideo', { query });
      const videos = (json.data?.videos || []).filter(v => v.dl);
      if (videos.length === 0) {
        console.warn(`[PINVIDEO] sin resultados para "${query}"`);
        return;
      }
      const elegidos = videos.sort(() => Math.random() - 0.5).slice(0, MAX_INTENTOS);
      for (const video of elegidos) {
        try {
          await reply({ video: { url: video.dl }, caption: video.title || undefined });
          return;
        } catch (e) {
          console.warn('[PINVIDEO] no se pudo enviar un video:', e.message);
        }
      }
      console.warn(`[PINVIDEO] ningún video enviable para "${query}"`);
    } catch (e) {
      console.error('[PINVIDEO]', e.message);
    }
  },
};
