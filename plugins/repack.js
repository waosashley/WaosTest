const U = require('../lib/utils');
const sharp = require('sharp');
const { descargarPack, enviarPack } = require('../lib/stickerpack');
const Procesos = require('../lib/procesos');

const USO = 'Uso: responde a un pack de stickers con *!repack descripción | Autor*\nEjemplo: *!repack Mi OC | Waos*';

module.exports = {
  name: 'repack',
  public: true,
  run: ({ sock, msg, groupJid, senderJid, args, reply }) => Procesos.seguir('repack', { grupo: groupJid, usuario: senderJid, detalle: 'descargando pack' }, async proceso => {
    const [nombre, autor] = args.join(' ').split('|').map(s => s.trim());
    if (!nombre) return reply({ text: USO });
    const packMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.stickerPackMessage;
    if (!packMsg) return reply({ text: USO });

    try {
      await reply({ text: '📦 Reempacando...' });
      const stickers = await descargarPack(packMsg);
      if (stickers.length < 3) {
        return reply({ text: `❌ Solo pude leer ${stickers.length} sticker(s) del pack; WhatsApp exige al menos 3.` });
      }
      const trayPng = await sharp(stickers[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      await enviarPack(sock, groupJid, { nombre, publisher: autor || U.getBotName(), stickers, trayPng, onProgreso: (i, n) => { proceso.verificar(); proceso.actualizar((i / n) * 100, 'empaquetando stickers'); } });
    } catch (e) {
      console.error('[REPACK]', e);
      return reply({ text: `❌ No pude reempacar el pack: ${String(e.message || e).slice(0, 160)}` });
    }
  }),
};
