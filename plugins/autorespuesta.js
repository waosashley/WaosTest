const AR = require('../lib/autoreply');

const USO = 'Uso (admins):\n*!autorespuesta palabra | respuesta*\n*!autorespuesta del palabra*\n*!autorespuesta list*';

module.exports = {
  name: 'autorespuesta',
  aliases: ['ar'],
  run: async ({ groupJid, isAdmin, args, reply }) => {
    if (!isAdmin) return;
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'list') {
      const lista = AR.listar(groupJid);
      if (!lista.length) return reply({ text: 'ℹ️ No hay respuestas automáticas en este grupo.' });
      return reply({ text: `🤖 *Respuestas automáticas:*\n${lista.map((r, i) => `${i + 1}. ${r.palabra} → ${r.respuesta}`).join('\n')}` });
    }

    if (sub === 'del') {
      const palabra = args.slice(1).join(' ').trim();
      if (!palabra) return reply({ text: 'Uso: !autorespuesta del <palabra>' });
      if (!AR.quitar(groupJid, palabra)) return reply({ text: `ℹ️ "${palabra}" no está en la lista.` });
      return reply({ text: `✅ Quitada: "${palabra}".` });
    }

    const texto = args.join(' ');
    const [palabra, ...resto] = texto.split('|');
    const respuesta = resto.join('|').trim();
    if (!palabra?.trim() || !respuesta) return reply({ text: USO });
    AR.agregar(groupJid, palabra.trim(), respuesta);
    return reply({ text: `✅ Cuando alguien diga "${palabra.trim()}", responderé.` });
  },
};
