const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const baileys = require('@whiskeysockets/baileys');
const sharp = require('sharp');
const { esWebpAnimado } = require('./audiosticker');

// Ruta de subida de packs: no está en el Baileys instalado, se registra en tiempo de ejecución
const RUTAS = ['/mms/sticker-pack', '/mms/sticker'];
let rutaActual = null;

const LIMITE_KB = { estatico: 100, animado: 500 };

// Stickerly puede servir PNG con extensión .webp; WhatsApp exige WebP real de 512x512 dentro del límite de tamaño
async function aWebp(buffer, animado) {
  const opciones = { animated: animado, limitInputPixels: false };
  let salida = null;
  for (const calidad of [80, 50, 30, 15, 5]) {
    salida = await sharp(buffer, opciones)
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: calidad })
      .toBuffer();
    if (salida.length <= (animado ? LIMITE_KB.animado : LIMITE_KB.estatico) * 1024) break;
  }
  return salida;
}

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
// Ejecuta fn sobre cada item con hasta `limite` tareas a la vez; devuelve los resultados en el mismo orden
async function enParalelo(items, limite, fn) {
  const resultados = new Array(items.length);
  let siguiente = 0;
  const worker = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      resultados[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, worker));
  return resultados;
}

// Reintenta fn ante un error (red o API inestable) antes de darlo por fallido
async function conReintentos(fn, intentos = 3) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    try {
      return await fn();
    } catch (e) {
      ultimo = e;
      await new Promise(r => setTimeout(r, 300 * (i + 1)));
    }
  }
  throw ultimo;
}

const CONCURRENCIA_CONVERSION = 6;

function repartirStickers(stickers) {
  const maximo = 60;
  const minimo = 3;
  if (stickers.length < minimo) return { packs: [], sueltos: stickers };
  const packs = [];
  for (let i = 0; i < stickers.length; i += maximo) packs.push(stickers.slice(i, i + maximo));
  const ultimo = packs.at(-1);
  if (ultimo.length < minimo) ultimo.unshift(...packs.at(-2).splice(-(minimo - ultimo.length)));
  return { packs, sueltos: [] };
}

async function enviarPack(sock, groupJid, { nombre, publisher, stickers, trayPng, onProgreso }) {
  const zip = new AdmZip();
  const entradas = [];
  let hechos = 0;
  const convertidos = await enParalelo(stickers, CONCURRENCIA_CONVERSION, async s => {
    // La metadata de origen (isAnimated) no es fiable: se detecta la animación en el propio archivo
    const animado = !!s.isAnimated || esWebpAnimado(s.buffer);
    // listo: ya es un WebP de 512x512 dentro del límite; volver a comprimirlo solo le quitaría calidad.
    const webp = s.listo ? s.buffer : await conReintentos(() => aWebp(s.buffer, animado));
    onProgreso?.(++hechos, stickers.length);
    return { webp, esAnimado: esWebpAnimado(webp) };
  });
  for (const [i, s] of stickers.entries()) {
    const fileName = `sticker-${i + 1}.webp`;
    zip.addFile(fileName, convertidos[i].webp);
    // Un sticker con sonido lleva su .opus en el zip y la marca 🔊 en su entrada
    if (s.audio) zip.addFile(s.audioName || `audio-${i + 1}.opus`, s.audio);
    entradas.push({ fileName, isAnimated: convertidos[i].esAnimado, emojis: s.audio ? ['🔊'] : (s.emojis || ['']), accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' });
  }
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

// Inverso de cifrar: verifica el MAC y descifra el archivo del pack; devuelve el zip
function descifrar(archivo, mediaKey) {
  const mac = archivo.subarray(archivo.length - 10);
  const cifrado = archivo.subarray(0, archivo.length - 10);
  const k = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), 'WhatsApp Sticker Pack Keys', 112));
  const iv = k.subarray(0, 16), cipherKey = k.subarray(16, 48), macKey = k.subarray(48, 80);
  const esperado = crypto.createHmac('sha256', macKey).update(Buffer.concat([iv, cifrado])).digest().subarray(0, 10);
  if (!esperado.equals(mac)) throw new Error('el MAC del pack no coincide');
  const d = crypto.createDecipheriv('aes-256-cbc', cipherKey, iv);
  return Buffer.concat([d.update(cifrado), d.final()]);
}

const aBuffer = valor => (typeof valor === 'string' ? Buffer.from(valor, 'base64') : Buffer.from(valor));

// Descarga y descifra un pack citado (stickerPackMessage); devuelve sus stickers como [{ buffer, isAnimated }]
async function descargarPack(packMsg) {
  const res = await fetch(`https://mmg.whatsapp.net${packMsg.directPath}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar el pack`);
  const archivo = Buffer.from(await res.arrayBuffer());
  if (!sha256(archivo).equals(aBuffer(packMsg.fileEncSha256))) throw new Error('el archivo del pack no coincide con su hash');
  const zip = new AdmZip(descifrar(archivo, aBuffer(packMsg.mediaKey)));
  const porNombre = new Map(zip.getEntries().map(e => [e.entryName, e.getData()]));
  // Los audios (.opus) se asocian en orden a los stickers marcados con 🔊
  const audios = zip.getEntries().filter(e => e.entryName.endsWith('.opus')).map(e => ({ name: e.entryName, data: e.getData() }));
  const stickers = [];
  for (const meta of packMsg.stickers || []) {
    const buffer = porNombre.get(meta.fileName);
    if (!buffer) continue;
    const audio = (meta.emojis || []).includes('🔊') ? audios.shift() : null;
    stickers.push({ buffer, isAnimated: !!meta.isAnimated, audio: audio?.data || null, audioName: audio?.name });
  }
  return stickers;
}

module.exports = { enviarPack, cifrar, descifrar, descargarPack, enParalelo, conReintentos, aWebp, repartirStickers };
