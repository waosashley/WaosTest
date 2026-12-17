const U = require('./utils');

const CACHE_GRUPO_MS = 10 * 60 * 1000;
const nombresGrupo = new Map();

function crearExif(packname, author) {
  const json = {
    'sticker-pack-id': 'com.ashp.audiosticker',
    'sticker-pack-name': packname,
    'sticker-pack-publisher': author,
    emojis: ['🔊'],
  };
  const cabecera = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  const datosJson = Buffer.from(JSON.stringify(json), 'utf-8');
  const exif = Buffer.concat([cabecera, datosJson]);
  exif.writeUIntLE(datosJson.length, 14, 4);
  return exif;
}

// Sustituye el EXIF del WebP (nombre del pack y autor) conservando la imagen
function reemplazarExifEnWebp(webpBuffer, packname, author) {
  if (webpBuffer.length < 16 || webpBuffer.toString('ascii', 0, 4) !== 'RIFF' || webpBuffer.toString('ascii', 8, 12) !== 'WEBP') {
    return webpBuffer;
  }
  const datosExif = crearExif(packname, author);
  const fragmentos = [];
  let offset = 12;
  let tieneVp8x = false;

  while (offset + 8 <= webpBuffer.length) {
    const id = webpBuffer.toString('ascii', offset, offset + 4);
    const size = webpBuffer.readUInt32LE(offset + 4);
    const final = Math.min(webpBuffer.length, offset + 8 + size + (size % 2));
    const fragmento = Buffer.from(webpBuffer.subarray(offset, final));
    if (id === 'VP8X') tieneVp8x = true;
    if (id !== 'EXIF') fragmentos.push({ id, fragmento });
    offset = final;
  }

  if (!tieneVp8x) {
    const vp8x = Buffer.alloc(18);
    vp8x.write('VP8X', 0, 4, 'ascii');
    vp8x.writeUInt32LE(10, 4);
    vp8x[8] = 0x18;
    vp8x.writeUIntLE(511, 12, 3);
    vp8x.writeUIntLE(511, 15, 3);
    fragmentos.unshift({ id: 'VP8X', fragmento: vp8x });
  } else {
    const entradaVp8x = fragmentos.find(f => f.id === 'VP8X');
    if (entradaVp8x && entradaVp8x.fragmento.length >= 18) entradaVp8x.fragmento[8] |= 0x08;
  }

  const relleno = datosExif.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  const cabeceraExif = Buffer.alloc(8);
  cabeceraExif.write('EXIF', 0, 4, 'ascii');
  cabeceraExif.writeUInt32LE(datosExif.length, 4);
  fragmentos.push({ id: 'EXIF', fragmento: Buffer.concat([cabeceraExif, datosExif, relleno]) });

  const cuerpo = Buffer.concat(fragmentos.map(f => f.fragmento));
  const cabecera = Buffer.alloc(12);
  cabecera.write('RIFF', 0, 4, 'ascii');
  cabecera.writeUInt32LE(cuerpo.length + 4, 4);
  cabecera.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([cabecera, cuerpo]);
}

function tieneExif(webpBuffer) {
  if (webpBuffer.length < 12 || webpBuffer.toString('ascii', 0, 4) !== 'RIFF') return false;
  let offset = 12;
  while (offset + 8 <= webpBuffer.length) {
    if (webpBuffer.toString('ascii', offset, offset + 4) === 'EXIF') return true;
    const size = webpBuffer.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  return false;
}

async function nombreDeGrupo(sock, groupJid) {
  const cacheada = nombresGrupo.get(groupJid);
  if (cacheada && Date.now() - cacheada.ts < CACHE_GRUPO_MS) return cacheada.nombre;
  const meta = await sock.groupMetadata(groupJid);
  nombresGrupo.set(groupJid, { nombre: meta.subject, ts: Date.now() });
  return meta.subject;
}

// Pack = nombre del bot. Autor = @usuario (sin números) + grupo donde se creó (o privado).
async function metadatosPorDefecto(sock, jid, quoted) {
  const usuario = String(quoted?.pushName || '').replace(/\d/g, '').replace(/[\x00-\x1F\x7F]/g, '').trim() || 'Usuario';
  // Autor: @usuario y, en otra línea, el grupo (o privado)
  let lugar = 'Privado';
  if (jid?.endsWith('@g.us')) {
    try { lugar = `Grupo: ${await nombreDeGrupo(sock, jid)}`; } catch { lugar = 'Grupo: (desconocido)'; }
  }
  return {
    packname: U.getBotName().slice(0, 100),
    author: `@${usuario}\n${lugar}`.slice(0, 100),
  };
}

// Añade el EXIF por defecto a los stickers que el bot envía sin metadatos (los que ya lo traen se respetan)
function instalarMetadatosStickers(sock) {
  const enviar = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, opts = {}) => {
    if (Buffer.isBuffer(content?.sticker) && !tieneExif(content.sticker)) {
      try {
        const { packname, author } = await metadatosPorDefecto(sock, jid, opts.quoted);
        content = { ...content, sticker: reemplazarExifEnWebp(content.sticker, packname, author) };
      } catch (e) {
        console.error('[STICKER-META]', e.message);
      }
    }
    return enviar(jid, content, opts);
  };
}

module.exports = { crearExif, reemplazarExifEnWebp, tieneExif, metadatosPorDefecto, instalarMetadatosStickers };
