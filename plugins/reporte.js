const U = require('../lib/utils');

module.exports = {
  name: 'reporte',
  aliases: ['solicitud', 'sugerencia', 'reportes'],
  public: true,
  run: async ({ sock, msg, senderJid, senderPn, args, groupJid, reply }) => {
    const contenido = args.join(' ').trim() || msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.conversation || '';
    if (!contenido) return reply({ text: 'Uso: !reporte <mensaje> (o responde a un mensaje con !reporte)' });
    const remitente = senderPn || senderJid;
    const aviso = `📨 Reporte de ${remitente.split('@')[0]}${groupJid.endsWith('@g.us') ? ` en ${groupJid}` : ''}:\n\n${contenido}`;
    const duenos = [...U.listarPrincipal(), ...U.listarRol('owner').map(o => o.num)];
    await Promise.all(duenos.map(num => sock.sendMessage(`${num}@s.whatsapp.net`, { text: aviso }).catch(() => {})));
    await reply({ text: '✅ Tu reporte fue enviado a los dueños del bot. ¡Gracias!' });
  },
};
