const U = require('../lib/utils');
const Subbot = require('../lib/subbot');

// Solo por privado y solo la dueña principal: genera el código para vincular su cuenta como subbot.
module.exports = {
  name: 'code',
  privado: true,
  run: async ({ groupJid, senderJid, senderPn, reply }) => {
    if (groupJid?.endsWith('@g.us')) return;
    if (!U.esPrincipalReal(senderJid, senderPn)) return;
    const jid = senderPn?.endsWith('@s.whatsapp.net') ? senderPn : groupJid;
    if (!jid?.endsWith('@s.whatsapp.net')) return reply({ text: '❌ No pude leer tu número. Escribe !code desde tu chat normal.' });
    try {
      const codigo = await Subbot.vincular(U.userNum(jid));
      await reply({ text: `🔑 Código de vinculación: *${codigo}*\n\nEn tu WhatsApp: Dispositivos vinculados › Vincular con número de teléfono, e introdúcelo.` });
    } catch (e) {
      console.error('[CODE]', e.message);
      await reply({ text: '❌ No se pudo generar el código: ' + String(e.message || e).slice(0, 120) });
    }
  },
};
