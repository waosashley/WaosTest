const { consultar } = require('../lib/stellarwa');

module.exports = {
  name: 'ytplay',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!ytplay <nombre o enlace de YouTube>*' });

    const params = /^https?:\/\//i.test(texto) ? { url: texto, type: 'mp3' } : { query: texto, type: 'mp3' };
    await reply({ text: '⏳ Buscando y descargando de YouTube...' });
    try {
      const { json } = await consultar('/dl/youtubeplay', params);
      const video = json?.result;
      if (!video?.dl) throw new Error('la API no devolvió el audio');
      await reply({ text: `🎵 *${video.title}*\n📺 ${video.channel} · ⏱️ ${video.duration}s · ${video.quality}` });
      await reply({ audio: { url: video.dl }, mimetype: 'audio/mpeg', fileName: video.fileName || 'audio.mp3' });
    } catch (e) {
      console.error('[YTPLAY]', e.message);
      await reply({ text: `❌ !ytplay falló: ${e.message}` });
    }
  },
};
