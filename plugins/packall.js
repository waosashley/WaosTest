const sharp = require('sharp');
const U = require('../lib/utils');
const { consultar, esInapropiado } = require('../lib/stellarwa');
const { enviarPack, enParalelo, conReintentos } = require('../lib/stickerpack');
const { descargarSticker } = require('./packsticker');
const { listados } = require('./buscarsticker');
const Procesos = require('../lib/procesos');

const USO = 'Responde al listado de *!buscarsticker* con *!packall [nombre]* para juntar todos sus packs en uno.';
const CONCURRENCIA_PACKS = 4;
const CONCURRENCIA_DESCARGAS = 8;

module.exports = {
  name: 'packall',
  public: true,
  run: ({ sock, msg, groupJid, senderJid, senderPn, args, reply, abierto }) => Procesos.seguir('packall', { grupo: groupJid, usuario: senderJid }, async proceso => {
    if (!abierto && !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });

    const idListado = msg.message?.extendedTextMessage?.contextInfo?.stanzaId;
    const listado = idListado && listados.get(idListado);
    if (!listado) return reply({ text: USO });

    const total = listado.codigos.length;
    await reply({ text: `📦 Juntando ${total} packs...` });

    try {
      // 1) Detalle de cada pack (en paralelo, con reintentos)
      let consultados = 0;
      const detalles = await enParalelo(listado.codigos, CONCURRENCIA_PACKS, async codigo => {
        proceso.verificar();
        try {
          const { json } = await conReintentos(() => consultar('/stickerly/detail', { url: `https://sticker.ly/s/${codigo}` }));
          const d = json.detalles || {};
          if (esInapropiado(d.name, d.author?.name, d.author?.username)) return [];
          return (d.stickers || []).filter(x => x.imageUrl);
        } catch (e) {
          return null;
        } finally {
          consultados++;
          proceso.actualizar((consultados / total) * 10, `consultando packs (${consultados}/${total})`);
        }
      });
      let fallidos = detalles.filter(d => d === null).length;
      const pendientes = detalles.filter(Boolean).flat();

      // 2) Descarga de todos los stickers (en paralelo, con reintentos)
      let descargados = 0;
      const totalStickers = pendientes.length;
      const descargas = await enParalelo(pendientes, CONCURRENCIA_DESCARGAS, async s => {
        proceso.verificar();
        try {
          const buffer = await conReintentos(() => descargarSticker(s.imageUrl));
          return { buffer, isAnimated: !!s.isAnimated };
        } catch (e) {
          return null;
        } finally {
          descargados++;
          proceso.actualizar(10 + (descargados / totalStickers) * 40, `descargando stickers (${descargados}/${totalStickers})`);
        }
      });
      const stickers = descargas.filter(Boolean);
      fallidos += descargas.filter(d => d === null).length;
      if (stickers.length < 3) return reply({ text: `❌ Solo conseguí ${stickers.length} sticker(s); WhatsApp exige al menos 3 por pack.` });

      // 3) Empaquetado y envío
      const trayPng = await sharp(stickers[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const nombre = args.join(' ').trim() || `Packs de ${listado.query}`;
      await enviarPack(sock, groupJid, {
        nombre,
        publisher: U.getBotName(),
        stickers,
        trayPng,
        onProgreso: (i, n) => { proceso.verificar(); proceso.actualizar(50 + (i / n) * 50, 'empaquetando stickers'); },
      });
      if (fallidos) await reply({ text: `ℹ️ ${fallidos} pack(s) o sticker(s) no se pudieron descargar tras reintentar.` });
    } catch (e) {
      if (proceso.cancelado) return reply({ text: '⏹ Proceso detenido.' });
      console.error('[PACKALL]', e.message);
      return reply({ text: `❌ No pude enviar el pack: ${String(e.message).slice(0, 160)}` });
    }
  }),
};
