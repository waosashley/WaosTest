const U = require('../lib/utils');
const Lienzo = require('../lib/lienzo');

// Enlace para entrar al lienzo comunitario. Se pide una vez por aparato: después la página recuerda a cada quien.
module.exports = {
  name: 'lienzo',
  aliases: ['mural'],
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply }) => {
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    const enGrupo = groupJid.endsWith('@g.us');
    try {
      const persona = await Lienzo.identificar([senderJid, senderPn], sock);
      if (!persona) return responder('⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.');
      const r = await Lienzo.enlace(persona, msg.pushName);
      if (!r) return responder('⚠️ El lienzo necesita una dirección fija y ahora no está disponible. La dueña puede revisarla con !dominio.');
      if (r.vetado) return responder('⛔ Ya no puedes entrar al lienzo.');
      const texto = `🎨 *Lienzo de la comunidad*\n${r.url}\n\nEs un dibujo gigante que nunca se borra. Todo el mundo pinta a la vez y ves los trazos en vivo.\n\n⏱️ Este enlace sirve una sola vez y caduca en 10 minutos. Después, ese aparato te recuerda: guarda la página y entra cuando quieras.\n⚠️ No lo reenvíes: quien lo abra pintaría con tu nombre. Cada quien pide el suyo con !lienzo.${enGrupo ? '\n\n🤫 Este mensaje solo lo puedes ver tú' : ''}`;
      if (enGrupo) await U.relayPrivadoEnGrupo(sock, groupJid, senderJid, { extendedTextMessage: { text: U.aPrefijo(texto) } });
      else await responder(texto);
    } catch (e) {
      console.error('[LIENZO]', e.message);
      return responder('❌ No se pudo abrir el lienzo. Prueba otra vez en un momento.');
    }
  },
};
