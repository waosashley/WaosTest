const util = require('util');
const U = require('../lib/utils');

// Solo la dueña principal (ni VIP ni owners), igual que !sh.
module.exports = {
  name: 'eval',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, commandText, reply }) => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });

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
