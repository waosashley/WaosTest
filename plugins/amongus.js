const { obtenerImagen } = require('../lib/lolhuman');
const { aSticker } = require('../lib/sticker');

module.exports = {
  name: 'amongus',
  public: true,
  run: async ({ args, reply }) => {
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: 'Uso: *!amongus <texto>*' });

    try {
      const imagen = await obtenerImagen('/amongus', { text: texto });
      return reply({ sticker: await aSticker(imagen) });
    } catch (e) {
      console.error('[AMONGUS]', e.message);
      await reply({ text: `❌ !amongus falló: ${e.message}` });
    }
  },
};
