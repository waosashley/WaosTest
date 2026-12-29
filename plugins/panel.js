const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Panel = require('../lib/panel');

// Panel web de configuración. Solo la dueña principal: ni testers ni owners.
module.exports = {
  name: 'panel',
  privado: true,
  segundoPlano: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    if (subbot) return; // el subbot silencia los textos: el enlace no llegaría
    if (!U.esPrincipalVerdadera(senderJid, senderPn) || !U.esPrincipalReal(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    }
    if ((args[0] || '').toLowerCase() === 'stop') {
      return reply({ text: Panel.cerrar() ? '🔴 Panel cerrado. El enlace ya no funciona.' : 'ℹ️ El panel no estaba abierto.' });
    }

    const enGrupo = groupJid.endsWith('@g.us');
    const privado = enGrupo ? (senderPn || senderJid) : groupJid;
    if (!Panel.rapido()) await reply({ text: '⏳ Abriendo el panel, puede tardar un minuto…' });
    let url;
    try { url = await Panel.enlace(); }
    catch (e) {
      console.error('[PANEL]', e.message);
      return reply({ text: '❌ No se pudo abrir el panel. Prueba otra vez en un momento.' });
    }
    try {
      await enviarEnlace(sock, privado, { url, boton: '🎀 Abrir panel', texto:
        `🎀 *Panel del bot*\n${url}\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. El panel se cierra tras 30 minutos sin usarlo, o antes con !panel stop.\n⚠️ No lo reenvíes: quien lo abra puede cambiar los ajustes del bot.`,
      });
    } catch (e) {
      Panel.cerrar();
      console.error('[PANEL] envío', e.message);
      return reply({ text: '❌ No pude enviarte el enlace por privado, así que cerré el panel.' });
    }
    if (enGrupo) await reply({ text: '✅ Te envié el enlace por privado.' });
  },
};
