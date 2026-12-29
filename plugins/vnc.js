const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Vnc = require('../lib/vnc');
const Mutes = require('../lib/mutes');

// Escritorio del servidor en el navegador. Solo la dueña principal: ni testers ni owners.
module.exports = {
  name: 'vnc',
  privado: true,
  segundoPlano: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    if (subbot) return; // el subbot silencia los textos: el enlace no llegaría
    if (!U.esPrincipalVerdadera(senderJid, senderPn) || !U.esPrincipalReal(senderJid, senderPn)) {
      return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    }
    const accion = (args[0] || '').toLowerCase();
    if (accion === 'stop') {
      return reply({ text: Vnc.detener() ? '🔴 VNC cerrado. El enlace ya no funciona.' : 'ℹ️ El VNC no estaba abierto.' });
    }
    if (accion !== 'start') {
      return reply({ text: U.aPrefijo(`🖥️ VNC: ${Vnc.activa() ? 'abierto' : 'cerrado'}\nUso: !vnc start | stop`) });
    }

    const enGrupo = groupJid.endsWith('@g.us');
    const privado = enGrupo ? (senderPn || senderJid) : groupJid;
    await reply({ text: '⏳ Abriendo el escritorio, puede tardar un minuto…' });
    let datos;
    try { datos = await Vnc.iniciar(); }
    catch (e) {
      console.error('[VNC]', e.message);
      return reply({ text: `❌ No se pudo abrir el VNC: ${String(e.message).slice(0, 150)}` });
    }
    try {
      await enviarEnlace(sock, privado, { url: datos.url, boton: '🖥️ Abrir escritorio', texto:
        `🖥️ *Escritorio del servidor*\n${datos.url}\n\n⏱️ Se cierra solo en ${Mutes.formatoRestante(datos.restanteMs)}, o antes con !vnc stop.\n⚠️ No reenvíes el enlace: quien lo tenga controla el servidor.`,
      });
    } catch (e) {
      Vnc.detener();
      console.error('[VNC] envío', e.message);
      return reply({ text: '❌ No pude enviarte el enlace por privado, así que cerré el VNC.' });
    }
    if (enGrupo) await reply({ text: '✅ Te envié el enlace por privado.' });
  },
};
