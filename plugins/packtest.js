// Prueba temporal: arma un pack de stickers propio y lo sube/envía como stickerPackMessage. Solo dueños.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const sharp = require('sharp');
const baileys = require('@whiskeysockets/baileys');
const U = require('../lib/utils');

const RUTAS = ['/mms/sticker-pack', '/mms/sticker'];
const COLORES = ['#ff6b6b', '#4ecdc4', '#ffe66d'];

const sticker = (color, texto) => sharp(Buffer.from(
  `<svg width="512" height="512"><rect width="512" height="512" rx="80" fill="${color}"/>` +
  `<text x="256" y="300" font-size="180" text-anchor="middle" font-family="sans-serif">${texto}</text></svg>`
)).webp().toBuffer();

async function construirZip() {
  const zip = new AdmZip();
  const stickers = [];
  for (const [i, color] of COLORES.entries()) {
    const nombre = `pt${i}-${crypto.randomBytes(6).toString('hex')}.webp`;
    zip.addFile(nombre, await sticker(color, String(i + 1)));
    stickers.push({ fileName: nombre, isAnimated: false, emojis: [''], accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' });
  }
  const tray = `tray-${crypto.randomBytes(6).toString('hex')}.png`;
  zip.addFile(tray, await sharp({ create: { width: 96, height: 96, channels: 4, background: '#000' } }).png().toBuffer());
  return { zip: zip.toBuffer(), stickers, tray };
}

// Mismo esquema que el pack verificado: HKDF "WhatsApp Sticker Pack Keys", AES-256-CBC y HMAC-SHA256 truncado a 10 bytes
function cifrar(zip) {
  const mediaKey = crypto.randomBytes(32);
  const k = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), 'WhatsApp Sticker Pack Keys', 112));
  const iv = k.subarray(0, 16), cipherKey = k.subarray(16, 48), macKey = k.subarray(48, 80);
  const c = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const cifrado = Buffer.concat([c.update(zip), c.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(Buffer.concat([iv, cifrado])).digest().subarray(0, 10);
  const archivo = Buffer.concat([cifrado, mac]);
  const sha = (b) => crypto.createHash('sha256').update(b).digest();
  return { mediaKey, archivo, fileSha256: sha(zip), fileEncSha256: sha(archivo) };
}

module.exports = {
  name: 'packtest',
  run: async ({ sock, groupJid, senderJid, senderPn, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden usar este comando.' });

    const { zip, stickers, tray } = await construirZip();
    const cifrado = cifrar(zip);
    const tmp = path.join(os.tmpdir(), `packtest-${Date.now()}.enc`);
    fs.writeFileSync(tmp, cifrado.archivo);

    let subida = null;
    let rutaOk = null;
    const errores = [];
    try {
      for (const ruta of RUTAS) {
        baileys.MEDIA_PATH_MAP['sticker-pack'] = ruta;
        try {
          const r = await sock.waUploadToServer(tmp, {
            mediaType: 'sticker-pack',
            fileEncSha256B64: cifrado.fileEncSha256.toString('base64'),
            timeoutMs: 60000,
          });
          if (r?.directPath) { subida = r; rutaOk = ruta; break; }
          errores.push(`${ruta}: sin directPath`);
        } catch (e) {
          errores.push(`${ruta}: ${e.message}`);
        }
      }
    } finally {
      fs.rmSync(tmp, { force: true });
    }

    if (!subida) return reply({ text: `❌ Subida fallida:\n${errores.join('\n')}` });

    await sock.relayMessage(groupJid, {
      stickerPackMessage: {
        stickerPackId: crypto.randomUUID(),
        name: 'Prueba ashp-bot',
        publisher: 'ashp-bot',
        stickers,
        fileLength: zip.length,
        fileSha256: cifrado.fileSha256,
        fileEncSha256: cifrado.fileEncSha256,
        mediaKey: cifrado.mediaKey,
        directPath: subida.directPath,
        mediaKeyTimestamp: Math.floor(Date.now() / 1000),
        trayIconFileName: tray,
        stickerPackSize: zip.length,
        stickerPackOrigin: 2,
      },
    });
    return reply({ text: `✅ Pack enviado (ruta ${rutaOk}).` });
  },
};
