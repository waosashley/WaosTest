const U = require('../lib/utils');

const experimentos = new Map([
  ['fichas', { descripcion: 'Tarjetas de imagen, video y carrusel con acciones', run: require('../lib/experimentos/fichas') }],
  ['gacha', { descripcion: 'Cápsula con cartas holográficas y revelación animada', run: require('../lib/experimentos/gacha') }],
  ['tsearch', { descripcion: 'Packs animados de Telegram más nítidos y fluidos: !test tsearch <texto>', run: ctx => require('../lib/experimentos/tsearch')(ctx) }],
  ['vladimita', { descripcion: 'Voz de Vladimita con efecto robótico de 0 a 10: !test vladimita 3.5 <texto>', run: ctx => require('../lib/experimentos/vladimita')(ctx) }],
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
