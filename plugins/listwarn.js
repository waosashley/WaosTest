const U = require('../lib/utils');

module.exports = {
  name: 'listwarn',
  run: async ({ groupJid, reply }) => {
    const prefijo = `${groupJid}:`;
    const entradas = Object.entries(U.warns).filter(([key]) => key.startsWith(prefijo));
    if (entradas.length === 0) return reply({ text: 'No hay usuarios con advertencias en este grupo.' });
    const jids = entradas.map(([key]) => key.slice(prefijo.length));
    const lista = entradas.map(([key, n], i) => `${i + 1}. @${U.userNum(key.slice(prefijo.length))} (${n}/3)`).join('\n');
    await reply({ text: `⚠️ Advertencias (${entradas.length}):\n\n${lista}`, mentions: jids });
  },
};
