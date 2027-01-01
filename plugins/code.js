const U = require('../lib/utils');
const Subbot = require('../lib/subbot');
const Business = require('../lib/parche-business');

// Solo por privado y solo la dueña principal: genera el código para vincular su cuenta como subbot.
// «!code business» lo vincula como teléfono Android con WhatsApp Business; sin nada, como navegador.
module.exports = {
  name: 'code',
  privado: true,
  run: async ({ groupJid, senderJid, senderPn, args = [], reply }) => {
    if (groupJid?.endsWith('@g.us')) return;
    if (!U.esPrincipalReal(senderJid, senderPn)) return;
    const jid = senderPn?.endsWith('@s.whatsapp.net') ? senderPn : groupJid;
    if (!jid?.endsWith('@s.whatsapp.net')) return reply({ text: '❌ No pude leer tu número. Escribe !code desde tu chat normal.' });
    // Se comprueba antes de vincular, porque vincular borra la sesión actual del subbot
    const modo = (args[0] || '').toLowerCase();
    if (args.length > 1 || !['', 'business'].includes(modo)) return reply({ text: U.aPrefijo('Uso: !code (normal) o !code business (si tu cuenta es de WhatsApp Business)') });
    if (modo && !Business.disponible()) return reply({ text: '❌ El modo Business no está disponible con la versión actual de la librería. Usa !code normal.' });
    try {
      const codigo = await Subbot.vincular(U.userNum(jid), modo || false);
      await reply({ text: `🔑 Código de vinculación${modo ? ' (Business)' : ''}: *${codigo}*\n\nEn tu WhatsApp${modo ? ' Business' : ''}: Dispositivos vinculados › Vincular con número de teléfono, e introdúcelo.` });
    } catch (e) {
      console.error('[CODE]', e.message);
      await reply({ text: '❌ No se pudo generar el código: ' + String(e.message || e).slice(0, 120) });
    }
  },
};
