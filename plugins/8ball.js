const RESPUESTAS = [
  'Sí', 'Definitivamente sí', 'Sin duda', 'Puedes confiar en ello', 'Probablemente',
  'Tal vez', 'No lo sé, pregunta luego', 'Mejor no te lo digo ahora', 'No cuentes con ello',
  'Mi respuesta es no', 'Muy dudoso', 'Definitivamente no',
];

module.exports = {
  name: '8ball',
  public: true,
  aliases: ['bola8'],
  run: async ({ args, reply }) => {
    const pregunta = args.join(' ').trim();
    if (!pregunta) return reply({ text: 'Uso: !8ball <pregunta>' });
    const respuesta = RESPUESTAS[Math.floor(Math.random() * RESPUESTAS.length)];
    return reply({ text: `🎱 *${pregunta}*\n${respuesta}` });
  },
};
