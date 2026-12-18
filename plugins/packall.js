const sharp = require('sharp');
const U = require('../lib/utils');
const { consultar, esInapropiado } = require('../lib/stellarwa');
const { enviarPack } = require('../lib/stickerpack');
const { descargarSticker } = require('./packsticker');
const { listados } = require('./buscarsticker');
const Procesos = require('../lib/procesos');

const USO = 'Responde al listado de *!buscarsticker* con *!packall [nombre]* para juntar todos sus packs en uno.';

module.exports = {
  name: 'packall',
  public: true,
  run: ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => Procesos.seguir('packall', { grupo: groupJid, usuario: senderJid }, async proceso => {
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });

    const idListado = msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
    const listado = idListado && listados.get(idListado);
    if (!listado) return reply({ text: USO });

    await reply({ text: `📦 Juntando ${listado.codigos.length} packs...` });
    const stickers = [];
    let fallidos = 0;
    for (const [i, codigo] of listado.codigos.entries()) {
      proceso.actualizar((i / listado.codigos.length) * 50, `descargando packs (${i}/${listado.codigos.length})`);
      try {
        const { json } = await consultar('/stickerly/detail', { url: `https://sticker.ly/s/${codigo}` });
        const detalles = json.detalles || {};
        if (esInapropiado(detalles.name, detalles.author?.name, detalles.author?.username)) {
          fallidos++;
          continue;
        }
        for (const s of (detalles.stickers || []).filter(x => x.imageUrl)) {
          try {
            stickers.push({ buffer: await descargarSticker(s.imageUrl), isAnimated: !!s.isAnimated });
          } catch (e) {
            fallidos++;
          }
        }
      } catch (e) {
        fallidos++;
      }
    }
    if (stickers.length < 3) return reply({ text: `❌ Solo conseguí ${stickers.length} sticker(s); WhatsApp exige al menos 3 por pack.` });

    try {
      const trayPng = await sharp(stickers[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const nombre = args.join(' ').trim() || `Packs de ${listado.query}`;
      await enviarPack(sock, groupJid, { nombre, publisher: U.getBotName(), stickers, trayPng, onProgreso: (i, n) => { proceso.verificar(); proceso.actualizar(50 + (i / n) * 50, 'empaquetando stickers'); } });
      if (fallidos) await reply({ text: `ℹ️ ${fallidos} pack(s) o sticker(s) no se pudieron descargar.` });
    } catch (e) {
      console.error('[PACKALL]', e.message);
      return reply({ text: `❌ No pude enviar el pack: ${String(e.message).slice(0, 160)}` });
    }
  }),
};
