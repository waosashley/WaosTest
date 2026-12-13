const AR = require('../lib/autoreply');
const U = require('../lib/utils');

const USO = 'Uso (admins):\n*!autorespuesta palabra | respuesta*\n*!autorespuesta @usuario | respuesta*\n*!autorespuesta del palabra*\n*!autorespuesta list*';

// Si la palabra empieza con una mención, la regla se activa al mencionar a ese usuario
function resolverPalabra(palabra, msg) {
  const mencionado = U.getMentionedJid(msg);
  if (mencionado && palabra.trim().startsWith('@')) return `@${U.userNum(mencionado)}`;
  return palabra.trim();
}

module.exports = {
  name: 'autorespuesta',
  aliases: ['ar'],
  run: async ({ groupJid, isAdmin, args, reply, msg }) => {
    if (!isAdmin) return;
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'list') {
      const lista = AR.listar(groupJid);
      if (!lista.length) return reply({ text: 'ℹ️ No hay respuestas automáticas en este grupo.' });
      return reply({ text: `🤖 *Respuestas automáticas:*\n${lista.map((r, i) => `${i + 1}. ${r.palabra} → ${r.respuesta}`).join('\n')}` });
    }

    if (sub === 'del') {
      const palabra = resolverPalabra(args.slice(1).join(' '), msg);
      if (!palabra) return reply({ text: 'Uso: !autorespuesta del <palabra>' });
      if (!AR.quitar(groupJid, palabra)) return reply({ text: `ℹ️ "${palabra}" no está en la lista.` });
      return reply({ text: `✅ Quitada: "${palabra}".` });
    }

    const texto = args.join(' ');
    const [crudo, ...resto] = texto.split('|');
    const palabra = resolverPalabra(crudo, msg);
    const respuesta = resto.join('|').trim();
    if (!palabra || !respuesta) return reply({ text: USO });
    if (!palabra.startsWith('@') && !AR.esPalabraValida(palabra)) {
      return reply({ text: '⚠️ La palabra debe tener letras o números (no solo emojis o signos).' });
    }
    // Menciones usadas en la respuesta: WhatsApp las escribe como @número en el texto y necesitan el array mentions para mostrar el nombre
    const mentions = (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [])
      .filter(jid => respuesta.includes(`@${U.userNum(jid)}`));
    AR.agregar(groupJid, palabra, respuesta, mentions);
    return reply({ text: `✅ Cuando alguien diga "${palabra}", responderé.` });
  },
};
