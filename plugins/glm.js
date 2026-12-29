const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Glm = require('../lib/glm');

// glm en una terminal web. Solo la dueña principal: ni testers ni owners.
module.exports = {
  name: 'glm',
  privado: true,
  segundoPlano: true,
  silencioso: true, // sin reacciones: las vería todo el grupo
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    if (subbot) return;
    // Como !susurro: en el grupo sale cifrado solo para quien lo pidió, también los errores. Si no se puede enviar, nunca va en público.
    const decir = async texto => {
      const text = U.aPrefijo(texto);
      if (groupJid.endsWith('@g.us')) await U.relayPrivadoEnGrupo(sock, groupJid, senderJid, { extendedTextMessage: { text } });
      else await reply({ text, linkPreview: null });
    };
    const avisar = texto => decir(texto).catch(e => console.error('[GLM] envío', e.message));

    if (!U.esPrincipalVerdadera(senderJid, senderPn) || !U.esPrincipalReal(senderJid, senderPn)) {
      return avisar('🔒 Solo la dueña principal puede usar este comando.');
    }
    const accion = (args[0] || '').toLowerCase();
    if (accion === 'stop') {
      return avisar(await Glm.detener() ? '🔴 GLM cerrado. El enlace ya no funciona.\nTu conversación quedó guardada: con !glm sigues donde ibas.' : 'ℹ️ GLM no estaba abierto.');
    }
    if (accion) return avisar('Uso: !glm (abre la terminal) o !glm stop (la cierra)');

    if (!Glm.rapido()) await avisar('⏳ Abriendo GLM, puede tardar un minuto…');
    let url;
    try { url = await Glm.enlace(); }
    catch (e) {
      console.error('[GLM]', e.message);
      return avisar('❌ No se pudo abrir GLM. Prueba otra vez en un momento.');
    }
    try {
      await enviarEnlace(sock, groupJid, { solo: groupJid.endsWith('@g.us') && senderJid, url, boton: '🤖 Abrir GLM', texto: `🤖 *GLM en tu navegador*\n${url}\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. La página se cierra tras 30 minutos sin escribir, pero GLM sigue abierto: escribe !glm y continúas donde ibas.\n🔴 Para cerrarlo del todo: !glm stop\n⚠️ No lo reenvíes: quien lo abra controla el servidor.` });
    } catch (e) {
      Glm.echar();
      console.error('[GLM] envío', e.message);
    }
  },
};
