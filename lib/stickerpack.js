const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const baileys = require('@whiskeysockets/baileys');

// Ruta de subida de packs: no está en el Baileys instalado, se registra en tiempo de ejecución
const RUTAS = ['/mms/sticker-pack', '/mms/sticker'];
let rutaActual = null;

const sha256 = b => crypto.createHash('sha256').update(b).digest();

// Mismo esquema que el pack de WhatsApp verificado: HKDF "WhatsApp Sticker Pack Keys", AES-256-CBC y HMAC-SHA256 truncado a 10 bytes
function cifrar(zip) {
  const mediaKey = crypto.randomBytes(32);
  const k = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), 'WhatsApp Sticker Pack Keys', 112));
  const iv = k.subarray(0, 16), cipherKey = k.subarray(16, 48), macKey = k.subarray(48, 80);
  const c = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const cifrado = Buffer.concat([c.update(zip), c.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(Buffer.concat([iv, cifrado])).digest().subarray(0, 10);
  const archivo = Buffer.concat([cifrado, mac]);
  return { mediaKey, archivo, fileSha256: sha256(zip), fileEncSha256: sha256(archivo) };
}

async function subirPack(sock, archivo, fileEncSha256) {
  const tmp = path.join(os.tmpdir(), `stickerpack-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.enc`);
  fs.writeFileSync(tmp, archivo);
  const rutas = rutaActual ? [rutaActual] : RUTAS;
  const errores = [];
  try {
    for (const ruta of rutas) {
      baileys.MEDIA_PATH_MAP['sticker-pack'] = ruta;
      try {
        const r = await sock.waUploadToServer(tmp, {
          mediaType: 'sticker-pack',
          fileEncSha256B64: fileEncSha256.toString('base64'),
          timeoutMs: 60000,
        });
        if (r?.directPath) { rutaActual = ruta; return r.directPath; }
        errores.push(`${ruta}: sin directPath`);
      } catch (e) {
        errores.push(`${ruta}: ${e.message}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  throw new Error(`subida fallida (${errores.join('; ')})`);
}

// stickers: [{ buffer, isAnimated }] en formato webp; trayPng: icono PNG de 96x96
async function enviarPack(sock, groupJid, { nombre, publisher, stickers, trayPng }) {
  const zip = new AdmZip();
  const entradas = stickers.map((s, i) => {
    const fileName = `sticker-${i + 1}.webp`;
    zip.addFile(fileName, s.buffer);
    return { fileName, isAnimated: !!s.isAnimated, emojis: [''], accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' };
  });
  const trayFileName = 'tray.png';
  zip.addFile(trayFileName, trayPng);
  const contenido = zip.toBuffer();

  const cifrado = cifrar(contenido);
  const directPath = await subirPack(sock, cifrado.archivo, cifrado.fileEncSha256);

  await sock.relayMessage(groupJid, {
    stickerPackMessage: {
      stickerPackId: crypto.randomUUID(),
      name: nombre,
      publisher,
      stickers: entradas,
      fileLength: contenido.length,
      fileSha256: cifrado.fileSha256,
      fileEncSha256: cifrado.fileEncSha256,
      mediaKey: cifrado.mediaKey,
      directPath,
      mediaKeyTimestamp: Math.floor(Date.now() / 1000),
      trayIconFileName: trayFileName,
      stickerPackSize: contenido.length,
      stickerPackOrigin: 2,
    },
  }, {});
}

module.exports = { enviarPack, cifrar };
