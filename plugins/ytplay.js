const { consultar } = require('../lib/stellarwa');

module.exports = {
  name: 'ytplay',
  public: true,
  run: async ({ args, reply }) => {
    const esMp4 = (args[0] || '').toLowerCase() === 'mp4';
    const texto = (esMp4 ? args.slice(1) : args).join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!ytplay <nombre o enlace>* (o *!ytplay mp4 <nombre o enlace>* para video)' });

    const tipo = esMp4 ? 'mp4' : 'mp3';
    const params = /^https?:\/\//i.test(texto) ? { url: texto, type: tipo } : { query: texto, type: tipo };
    await reply({ text: `⏳ Buscando y descargando de YouTube (${tipo})...` });
    try {
      const { json } = await consultar('/dl/youtubeplay', params);
      const video = json?.result;
      if (!video?.dl) throw new Error('la API no devolvió el archivo');
      await reply({ text: `🎬 *${video.title}*\n📺 ${video.channel} · ⏱️ ${video.duration}s · ${video.quality}` });
      if (esMp4) {
        await reply({ video: { url: video.dl }, mimetype: 'video/mp4', fileName: video.fileName || 'video.mp4' });
      } else {
        await reply({ audio: { url: video.dl }, mimetype: 'audio/mpeg', fileName: video.fileName || 'audio.mp3' });
      }
    } catch (e) {
      console.error('[YTPLAY]', e.message);
      await reply({ text: `❌ !ytplay falló: ${e.message}` });
    }
  },
};
