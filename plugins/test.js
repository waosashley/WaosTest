const U = require('../lib/utils');

const experimentos = new Map([
  ['fichas', { descripcion: 'Tarjetas de imagen, video y carrusel con acciones', run: require('../lib/experimentos/fichas') }],
  ['gacha', { descripcion: 'Cápsula con cartas holográficas y revelación animada', run: require('../lib/experimentos/gacha') }],
  ['teto', { descripcion: 'Kasane Teto con voz natural por IA: !test teto (feliz) <texto>', run: require('../lib/experimentos/teto') }],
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
