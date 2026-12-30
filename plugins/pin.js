const { esInapropiado } = require('../lib/stellarwa');
const { buscar, preparar, clavesDe } = require('../lib/pinterest');
const Vistos = require('../lib/pin-vistos');
const U = require('../lib/utils');

const MAX_IMAGENES = 6;
const MAX_RESULTADOS = 100;

module.exports = {
  name: 'pin',
  public: true,
  segundoPlano: true,
  run: async ({ args, reply, groupJid }) => {
    const query = args.join(' ').trim();
    if (!query || query.length > 150) return reply({ text: U.aPrefijo('❌ Uso: !pin <búsqueda> (hasta 150 caracteres).') });
    if (esInapropiado(query)) return reply({ text: '❌ Esa búsqueda no está permitida.' });

    try {
      const chat = `pin|${groupJid}`;
      const { resultados: seleccion, repetidos } = await Vistos.elegir({ chat, query, cuantos: MAX_IMAGENES, buscar: q => buscar(q, MAX_RESULTADOS), clavesDe });
      const resultados = [];
      for (let i = 0; i < seleccion.length && resultados.length < MAX_IMAGENES;) {
        const cantidad = Math.min(3, MAX_IMAGENES - resultados.length);
        const lote = await Promise.all(seleccion.slice(i, i + cantidad).map(async resultado => {
          const claves = clavesDe(resultado);
          if (!repetidos && Vistos.visto(chat, claves)) return null; // otro !pin a la vez se la quedó
          Vistos.marcar(chat, claves);
          const imagen = await preparar(resultado).catch(() => null);
          if (!imagen && !repetidos) Vistos.liberar(chat, claves);
          return imagen;
        }));
        resultados.push(...lote.filter(Boolean));
        i += cantidad;
      }
      if (!resultados.length) return reply({ text: '❌ No encontré imágenes de Pinterest que pudiera mostrar.' });

      if (repetidos) await reply({ text: '🔁 Ya salieron todas las imágenes que encuentro de eso; repito las más antiguas.' });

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
