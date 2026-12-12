const { consultar } = require('../lib/stellarwa');

// Descarga de YouTube con la API de Stellarwa: type = 'mp3' (audio) o 'mp4' (video)
function crearDescarga(tipo) {
  return async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: `Uso: *!ytmp${tipo === 'mp3' ? '3' : '4'} <nombre o enlace>*` });

    const params = /^https?:\/\//i.test(texto) ? { url: texto, type: tipo } : { query: texto, type: tipo };
    await reply({ text: `⏳ Descargando de YouTube (${tipo})...` });
    try {
      const { json } = await consultar('/dl/youtubeplay', params);
      const video = json?.result;
      if (!video?.dl) throw new Error('la API no devolvió el archivo');
      await reply({ text: `🎬 *${video.title}*\n📺 ${video.channel} · ⏱️ ${video.duration}s · ${video.quality}` });
      const esVideo = /\.mp4$/i.test(video.fileName || '');
      if (esVideo) {
        await reply({ video: { url: video.dl }, mimetype: 'video/mp4', fileName: video.fileName });
      } else {
        if (tipo === 'mp4') await reply({ text: '⚠️ La API devolvió audio para este video; lo envío como audio.' });
        await reply({ audio: { url: video.dl }, mimetype: 'audio/mpeg', fileName: video.fileName || 'audio.mp3' });
      }
    } catch (e) {
      console.error(`[YTMP${tipo === 'mp3' ? '3' : '4'}]`, e.message);
      await reply({ text: `❌ !ytmp${tipo === 'mp3' ? '3' : '4'} falló: ${e.message}` });
    }
  };
}

module.exports = [
  { name: 'ytmp3', aliases: ['ytplay'], public: true, run: crearDescarga('mp3') },
  { name: 'ytmp4', public: true, run: crearDescarga('mp4') },
];
