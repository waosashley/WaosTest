const QRCode = require('qrcode');
const { textoDe } = require('../lib/texto');

const MAX = 500;

module.exports = {
  name: 'qr',
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) => {
    const texto = textoDe(args, msg);
    if (!texto) return reply({ text: 'Uso: !qr <texto o enlace> (o responde a un mensaje)' });
    if (texto.length > MAX) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX} caracteres).` });
    const png = await QRCode.toBuffer(texto, { type: 'png', width: 512, margin: 2 });
    await sock.sendMessage(groupJid, { image: png, caption: '📱 Código QR' }, { quoted: msg });
  },
};
