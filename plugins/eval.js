const util = require('util');
const U = require('../lib/utils');

module.exports = {
  name: 'eval',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: 'A1' });

    const codigo = commandText.replace(/^\S+\s*/, '').trim();
    if (!codigo) return reply({ text: 'Uso: !eval <código>' });

    try {
      let resultado = await eval(`(async () => { ${codigo} })()`);
      if (typeof resultado !== 'string') {
        resultado = util.inspect(resultado, { depth: 2 });
      }
      return reply({ text: resultado.slice(0, 4000) });
    } catch (e) {
      return reply({ text: `❌ ${e.message}` });
    }
  },
};
