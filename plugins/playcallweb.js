const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Sitio = require('../lib/playcall-sitio');

// Página para llamar a alguien, ponerle canciones y voces y oír lo que dice.
module.exports = {
  name: 'playcallweb',
  aliases: ['pcw'],
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply, subbot, abierto }) => {
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return responder('🔒 Solo los owners y VIP pueden hacer llamadas con el bot.');
    if (subbot) return responder('⚠️ Escribe *!playcallweb* donde esté el bot principal; en la página puedes elegir el subbot.');
    try {
      const ids = await Sitio.identificar([senderJid, senderPn], sock);
      if (!ids.length) return responder('⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.');
      if (!Sitio.rapido()) await responder('⏳ Preparando tu página, puede tardar un minuto…');
      const url = await Sitio.enlace(ids, msg.pushName);
      const texto = `📞 *Llamadas con música y voces*\n${url}\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. No se lo pases a nadie: quien lo abra podrá llamar en tu nombre.`;
      await enviarEnlace(sock, groupJid, { solo: groupJid.endsWith('@g.us') && senderJid, texto, url, boton: '📞 Abrir llamadas' });
    } catch (e) {
      console.error('[PLAYCALLWEB]', e.message);
      return responder('❌ No se pudo abrir la página. Prueba otra vez en un momento.');
    }
  },
};
