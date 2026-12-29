const { esInapropiado } = require('../lib/stellarwa');
const { buscar, preparar } = require('../lib/pinterest');
const U = require('../lib/utils');

const MAX_IMAGENES = 6;

module.exports = {
  name: 'pin',
  public: true,
  segundoPlano: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query || query.length > 150) return reply({ text: U.aPrefijo('❌ Uso: !pin <búsqueda> (hasta 150 caracteres).') });
    if (esInapropiado(query)) return reply({ text: '❌ Esa búsqueda no está permitida.' });

    try {
      const seleccion = await buscar(query);
      const resultados = [];
      for (let i = 0; i < seleccion.length && resultados.length < MAX_IMAGENES;) {
        const cantidad = Math.min(3, MAX_IMAGENES - resultados.length);
        const lote = await Promise.all(seleccion.slice(i, i + cantidad)
          .map(resultado => preparar(resultado).catch(() => null)));
        resultados.push(...lote.filter(Boolean));
        i += cantidad;
      }
      if (!resultados.length) return reply({ text: '❌ No encontré imágenes de Pinterest que pudiera mostrar.' });

      const opciones = { mediaUploadTimeoutMs: 15_000 };
      if (resultados.length === 1) return await reply({ image: resultados[0] }, opciones);
      const album = await reply({ album: { expectedImageCount: resultados.length } });
      if (!album?.key?.id) throw new Error('WhatsApp no devolvió el ID del álbum.');
      const { key } = album;
      for (const image of resultados) await reply({ image, albumParentKey: key }, opciones);
    } catch {
      return reply({ text: '❌ No pude mostrar los resultados de Pinterest. Inténtalo más tarde.' });
    }
  },
};
