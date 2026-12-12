const { consultar } = require('../lib/stellarwa');

module.exports = {
  name: 'lyrics',
  aliases: ['letra'],
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!lyrics <canción> <artista>*' });

    await reply({ text: '🔎 Buscando la letra...' });
    try {
      const { json } = await consultar('/tools/lyrics', { query: texto });
      const cancion = json?.data?.[0];
      if (!cancion?.lyrics) throw new Error('no encontré la letra');
      const cabecera = `🎵 *${cancion.title}* — ${cancion.artist}`;
      await reply({ text: `${cabecera}\n\n${cancion.lyrics}`.slice(0, 4000) });
    } catch (e) {
      console.error('[LYRICS]', e.message);
      await reply({ text: `❌ !lyrics falló: ${e.message}` });
    }
  },
};
