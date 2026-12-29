const U = require('../lib/utils');

// Voces públicas de fish.audio, para elegir la de !yasuri.
const yasuri = (id, voz) => ctx => require('../lib/voz-fish').comandoVoz({ name: `test ${id}`, nombre: 'Yasuri', voz }).run(ctx);

const experimentos = new Map([
  ['fichas', { descripcion: 'Tarjetas de imagen, video y carrusel con acciones', run: require('../lib/experimentos/fichas') }],
  ['gacha', { descripcion: 'Cápsula con cartas holográficas y revelación animada', run: require('../lib/experimentos/gacha') }],
  ['manga', { descripcion: '!buscarmanga en un carrusel con portadas: !test manga <texto>', run: ctx => require('../lib/experimentos/manga')(ctx) }],
  ['tsearch', { descripcion: 'Packs animados de Telegram más nítidos y fluidos: !test tsearch <texto>', run: ctx => require('../lib/experimentos/tsearch')(ctx) }],
  ['vladimita', { descripcion: 'Voz de Vladimita con efecto robótico de 0 a 10: !test vladimita 3.5 <texto>', run: ctx => require('../lib/experimentos/vladimita')(ctx) }],
  ['yasuri1', { descripcion: 'Voz antigua de !yasuri: !test yasuri1 <texto>', run: yasuri('yasuri1', '1ae6ce727b374f559ef71f8a9158aecd') }],
  ['yasuri2', { descripcion: 'Voz nueva de !yasuri: !test yasuri2 <texto>', run: yasuri('yasuri2', '390e429b537a4d9dacc80d8aeeee5837') }],
]);

module.exports = {
  name: 'test',
  public: true,
  run(ctx) {
    const [nombre, ...args] = ctx.args;
    const experimento = experimentos.get(nombre?.toLowerCase());
    if (experimento) return experimento.run({ ...ctx, args });

    const disponibles = [...experimentos].map(([id, { descripcion }]) => `• !test ${id} — ${descripcion}`);
    return ctx.reply({ text: U.aPrefijo([
      ...(nombre ? ['❌ Experimento no encontrado.', ''] : []),
      '🧪 *Laboratorio del bot*',
      ...(disponibles.length ? disponibles : ['No hay experimentos activos por ahora.']),
    ].join('\n')) });
  },
};
