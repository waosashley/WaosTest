const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Sitio = require('../lib/encuestaimg-sitio');

// Encuestas con foto en cada opción. Se arman en una página para no llenar el grupo ni dar pistas antes de tiempo.
module.exports = {
  name: 'encuestaimg',
  aliases: ['encuestaimagen'],
  public: true, // el permiso de verdad se mira aquí y en cada envío
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply, subbot }) => {
    const responder = texto => reply({ text: U.aPrefijo(texto) });
    if (!groupJid?.endsWith('@g.us')) return responder('ℹ️ Escribe *!encuestaimg* en uno de tus grupos.');
    if (subbot) return responder('⚠️ Las encuestas con imágenes solo funcionan en grupos donde está el bot principal.');
    try {
      const ids = await Sitio.identificar([senderJid, senderPn], sock);
      const grupos = ids.length ? await Sitio.destinos(ids) : [];
      if (!grupos.length) return responder('🔒 Las encuestas con imágenes son para los admins de un grupo donde esté el bot.');
      if (!Sitio.rapido()) await responder('⏳ Preparando tu página, puede tardar un minuto…');
      const url = await Sitio.enlace(ids, msg.pushName);
      // Como !susurro: sale en el grupo, pero solo lo ve quien lo pidió
      await enviarEnlace(sock, groupJid, { solo: senderJid, url, boton: '🗳️ Armar encuesta', texto: `🗳️ *Encuesta con imágenes*\nÁrmala aquí y elige a qué grupo va (puedes en ${grupos.length}):\n${url}\n\n⏱️ El enlace caduca en 10 minutos y sirve una sola vez. No lo reenvíes: quien lo abra podría enviar encuestas en tu nombre.\n\n🤫 Este mensaje solo lo puedes ver tú` });
    } catch (e) {
      console.error('[ENCUESTAIMG]', e.message);
      return responder('❌ No se pudo abrir la página. Prueba otra vez en un momento.');
    }
  },
};
