const U = require('../lib/utils');
const arcade = require('../lib/experimentos/arcade');

const experimentos = new Map([
  ['arcade', { descripcion: 'Catálogo interactivo de juegos', run: arcade }],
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
      'Estas versiones no sustituyen a los comandos originales.',
      '',
      ...disponibles,
    ].join('\n')) });
  },
};
