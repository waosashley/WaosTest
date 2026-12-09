const figlet = require('figlet');
const { textoDe } = require('../lib/texto');

const MAX_CARACTERES = 40;
const ANCHO = 36; // columnas que caben en un móvil sin cortar la línea

module.exports = {
  name: 'ascii',
  public: true,
  run: async ({ args, msg, reply }) => {
    // Las comillas invertidas romperían el bloque de código que mantiene la alineación
    const texto = textoDe(args, msg).replace(/`/g, "'").replace(/\s+/g, ' ');
    if (!texto) return reply({ text: 'Uso: !ascii <texto> (máx. 40 caracteres, o responde a un mensaje)' });
    if (texto.length > MAX_CARACTERES) return reply({ text: `⚠️ Máximo ${MAX_CARACTERES} caracteres.` });
    const arte = figlet.textSync(texto, { font: 'Small', width: ANCHO, whitespaceBreak: true })
      .split('\n')
      .map(l => l.trimEnd())
      .join('\n')
      .replace(/^\n+|\n+$/g, '');
    return reply({ text: '```\n' + arte + '\n```' });
  },
};
