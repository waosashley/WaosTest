const sharp = require('sharp');
const AdmZip = require('adm-zip');
const U = require('../lib/utils');

const MAX_FOTOGRAMAS = 150;
const USO = 'Uso: responde a un sticker con *!robarsticker 1* (fotogramas al privado) o *!robarsticker 2* (archivo zip en el chat).';

// Separa un sticker (estático o animado) en PNG por fotograma
async function extraerFotogramas(buffer) {
  const { pages = 1 } = await sharp(buffer, { animated: true }).metadata();
  const total = Math.min(pages, MAX_FOTOGRAMAS);
  const fotogramas = [];
  for (let p = 0; p < total; p++) {
    fotogramas.push(await sharp(buffer, { animated: true, page: p }).png().toBuffer());
  }
  return { fotogramas, recortado: pages > MAX_FOTOGRAMAS };
}

module.exports = {
  name: 'robarsticker',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    const opcion = (args || [])[0];
    if (opcion !== '1' && opcion !== '2') return reply({ text: USO });

    const q = U.getQuotedMedia(msg);
    if (q?.type !== 'sticker') return reply({ text: USO });

    let extraccion;
    try {
      const buffer = await U.downloadStickerBuffer(q.media);
      extraccion = await extraerFotogramas(buffer);
    } catch (e) {
      console.error('[ROBARSTICKER]', e);
      return reply({ text: '❌ No pude extraer los fotogramas de ese sticker.' });
    }

    const { fotogramas, recortado } = extraccion;
    const aviso = `${fotogramas.length} ${fotogramas.length === 1 ? 'fotograma' : 'fotogramas'}${recortado ? ` (máximo ${MAX_FOTOGRAMAS})` : ''}`;

    if (opcion === '1') {
      await sock.sendMessage(senderJid, { text: `🖼️ Te envío ${aviso}.` });
      for (const png of fotogramas) {
        await sock.sendMessage(senderJid, { image: png });
      }
      return reply({ text: '📩 Fotogramas enviados a tu privado.' });
    }

    const zip = new AdmZip();
    fotogramas.forEach((png, i) => zip.addFile(`fotograma_${String(i + 1).padStart(3, '0')}.png`, png));
    await sock.sendMessage(groupJid, {
      document: zip.toBuffer(),
      mimetype: 'application/zip',
      fileName: 'sticker_fotogramas.zip',
      caption: `🗜️ ${aviso}`,
    }, { quoted: msg });
  },
};
