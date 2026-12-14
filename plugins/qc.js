const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');
const E = require('../lib/economy');
const AudioSticker = require('../lib/audiosticker');
const SA = require('./sa');

const execFileAsync = promisify(execFile);

// Nombre a mostrar: primero el pushName guardado; si no, el nombre del perfil del grupo; si no, el número.
async function nombreDe(sock, groupJid, jid) {
  const guardado = await Nombres.obtener(sock, jid);
  if (guardado) return guardado;
  const num = U.userNum(jid);
  const enGrupo = groupJid ? E.nombreEnGrupo(groupJid, jid) : null;
  if (enGrupo && enGrupo !== num) return enGrupo;
  return `+${num}`;
}
const TAM = 512;
// Ancho útil de la burbuja (352px menos margen) en unidades de anchoCaracter
const ANCHO_LINEA = 21;
const LINEA_PX = 34;
const BARRAS_ONDA = 28;
const FPS_AUDIO = 10;
const DURACION_AUDIO_QC = 30;
const NUMERO_ARG = /^\+?\d{8,15}$/;

// Quita solo caracteres sin glifo posible (surrogates sueltos, área privada); las tipografías Unicode se dibujan con la fuente.
function normalizar(texto) {
  return String(texto).replace(/[\p{Cs}\p{Co}]/gu, '');
}

const FUENTE = "'DejaVu Sans', 'Noto Sans', 'Noto Color Emoji', 'Liberation Sans', Arial, sans-serif";

function escXml(texto) {
  return texto.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

// Ancho aproximado de un carácter en unidades de una letra minúscula normal (las mayúsculas y letras anchas ocupan más)
function anchoCaracter(c) {
  if (/[il.,:;'!|\s]/.test(c)) return 0.5;
  if (/[WMmw@%]/.test(c)) return 1.8;
  if (/\p{Lu}/u.test(c)) return 1.2;
  if (c.codePointAt(0) > 0x2000) return 2;
  return 1;
}

function anchoTexto(texto) {
  return Array.from(texto).reduce((suma, c) => suma + anchoCaracter(c), 0);
}

// Parte una palabra demasiado ancha en trozos que quepan en una línea (por code points, para no partir emojis)
function partirPalabra(palabra) {
  const trozos = [];
  let actual = '';
  for (const c of Array.from(palabra)) {
    if (actual && anchoTexto(actual + c) > ANCHO_LINEA) { trozos.push(actual); actual = ''; }
    actual += c;
  }
  if (actual) trozos.push(actual);
  return trozos;
}

// Parte el texto en líneas que quepan en la burbuja, respetando saltos de línea y palabras.
function envolver(texto) {
  const lineas = [];
  for (const parrafo of texto.split('\n')) {
    let actual = '';
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const trozos = anchoTexto(palabra) > ANCHO_LINEA ? partirPalabra(palabra) : [palabra];
      if (trozos.length > 1) {
        if (actual) { lineas.push(actual); actual = ''; }
        lineas.push(...trozos.slice(0, -1));
        actual = trozos[trozos.length - 1];
      } else if (!actual) actual = palabra;
      else if (anchoTexto(actual + ' ' + palabra) <= ANCHO_LINEA) actual += ' ' + palabra;
      else { lineas.push(actual); actual = palabra; }
    }
    lineas.push(actual);
  }
  return lineas.slice(0, 12);
}

async function fotoDePerfil(sock, jid) {
  try {
    const url = await sock.profilePictureUrl(jid, 'image');
    const res = await fetch(url);
    if (!res.ok) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer())).resize(96, 96, { fit: 'cover' }).png().toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch (e) {
    return null;
  }
}

async function tarjeta({ nombre, texto, foto }) {
  nombre = normalizar(nombre);
  const lineas = envolver(normalizar(texto));
  const bocadillo = Math.max(120, 90 + lineas.length * LINEA_PX);
  const yBocadillo = Math.round((TAM - bocadillo) / 2);
  const texts = lineas.map((l, i) =>
    `<text x="150" y="${yBocadillo + 74 + i * LINEA_PX}" font-family="${FUENTE}" font-size="26" fill="#ffffff">${escXml(l)}</text>`
  ).join('');
  const avatar = foto
    ? `<clipPath id="c"><circle cx="70" cy="${yBocadillo + 40}" r="40"/></clipPath><image href="${foto}" x="30" y="${yBocadillo}" width="80" height="80" clip-path="url(#c)"/>`
    : `<circle cx="70" cy="${yBocadillo + 40}" r="40" fill="#555"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${TAM}" height="${TAM}">
    ${avatar}
    <rect x="130" y="${yBocadillo}" width="352" height="${bocadillo}" rx="24" fill="#1f2c34"/>
    <text x="150" y="${yBocadillo + 42}" font-family="${FUENTE}" font-size="24" font-weight="bold" fill="#53bdeb">${escXml(nombre)}</text>
    ${texts}
  </svg>`;
  return sharp(Buffer.from(svg))
    .resize(TAM, TAM, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp()
    .toBuffer();
}

// Forma de onda real: RMS de BARRAS_ONDA tramos del audio, normalizado a 0.15..1
async function formaDeOnda(ogg) {
  const ruta = SA.tmpPath('.ogg');
  try {
    fs.writeFileSync(ruta, ogg);
    const { stdout } = await execFileAsync('ffmpeg', ['-v', 'error', '-i', ruta, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    const muestras = stdout.length / 2;
    const bloque = Math.max(1, Math.floor(muestras / BARRAS_ONDA));
    const valores = [];
    for (let b = 0; b < BARRAS_ONDA; b++) {
      let suma = 0;
      let n = 0;
      for (let i = b * bloque; i < Math.min((b + 1) * bloque, muestras); i++) {
        const s = stdout.readInt16LE(i * 2);
        suma += s * s;
        n++;
      }
      valores.push(n ? Math.sqrt(suma / n) : 0);
    }
    const maximo = Math.max(...valores, 1);
    return valores.map(v => Math.max(0.15, v / maximo));
  } finally {
    SA.borrar([ruta]);
  }
}

function formatoTiempo(segundos) {
  const s = Math.floor(segundos);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Fotograma de una nota de voz: burbuja con ondas, progreso y avatar (mismo estilo que la tarjeta de texto)
function fotogramaAudio({ nombre, foto, ondas, progreso, transcurrido, total }) {
  const yBurbuja = 196;
  const yCentro = 256;
  const playadas = Math.round(progreso * BARRAS_ONDA);
  const barras = ondas.map((v, i) => {
    const alto = Math.round(8 + v * 44);
    const x = 216 + i * 8;
    const color = i < playadas ? '#53bdeb' : '#8696a0';
    return `<rect x="${x}" y="${yCentro - alto / 2}" width="5" height="${alto}" rx="2.5" fill="${color}"/>`;
  }).join('');
  const avatar = foto
    ? `<clipPath id="c"><circle cx="70" cy="${yCentro}" r="40"/></clipPath><image href="${foto}" x="30" y="${yCentro - 40}" width="80" height="80" clip-path="url(#c)"/>`
    : `<circle cx="70" cy="${yCentro}" r="40" fill="#555"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${TAM}" height="${TAM}">
    ${avatar}
    <rect x="130" y="${yBurbuja}" width="352" height="120" rx="24" fill="#1f2c34"/>
    <text x="150" y="${yBurbuja + 30}" font-family="${FUENTE}" font-size="22" font-weight="bold" fill="#53bdeb">${escXml(normalizar(nombre))}</text>
    <circle cx="178" cy="${yCentro}" r="22" fill="#00a884"/>
    <polygon points="172,${yCentro - 11} 172,${yCentro + 11} 190,${yCentro}" fill="#ffffff"/>
    ${barras}
    <text x="216" y="${yBurbuja + 108}" font-family="${FUENTE}" font-size="16" fill="#8696a0">${formatoTiempo(transcurrido)} / ${formatoTiempo(total)}</text>
  </svg>`;
  return Buffer.from(svg);
}

// Renderiza los fotogramas a PNG y los une en un WebP animado en bucle
async function audioAWebpAnimado({ nombre, foto, ogg, seconds }) {
  const ondas = await formaDeOnda(ogg);
  const carpeta = path.join(U.TMP_DIR, `qcaudio_${crypto.randomBytes(6).toString('hex')}`);
  const salida = SA.tmpPath('.webp');
  fs.mkdirSync(carpeta);
  try {
    const total = Math.max(1, seconds);
    const fotogramas = Math.max(1, Math.round(total * FPS_AUDIO));
    for (let i = 0; i < fotogramas; i++) {
      const svg = fotogramaAudio({ nombre, foto, ondas, progreso: i / fotogramas, transcurrido: i / FPS_AUDIO, total });
      const nombreArchivo = path.join(carpeta, `f${String(i).padStart(4, '0')}.png`);
      await sharp(svg).png().toFile(nombreArchivo);
    }
    let webp = null;
    for (const calidad of [70, 50, 35]) {
      await execFileAsync('ffmpeg', ['-y', '-framerate', String(FPS_AUDIO), '-i', path.join(carpeta, 'f%04d.png'),
        '-an', '-c:v', 'libwebp_anim', '-loop', '0', '-quality', String(calidad), '-f', 'webp', salida]);
      webp = fs.readFileSync(salida);
      if (webp.length <= SA.LIMITE_WEBP) break;
    }
    return webp;
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
    SA.borrar([salida]);
  }
}

// Responder a una nota de voz con !qc: sticker animado con la burbuja y el audio original
async function qcAudio({ sock, msg, groupJid, citado, ctx, reply, autorMostrado, nombreFijo }) {
  const raw = await SA.descargar(citado.audioMessage, 'audio');
  if (!raw.length) return reply({ text: '❌ No se pudo descargar el audio citado.' });
  const { ogg, seconds } = await SA.convertirAOgg(raw, U.audioExtFromMime(citado.audioMessage.mimetype), DURACION_AUDIO_QC);
  const autor = autorMostrado || ctx.participant || ctx.remoteJid || U.getSenderJid(msg);
  const webp = await audioAWebpAnimado({
    nombre: nombreFijo || await nombreDe(sock, groupJid, autor),
    foto: await fotoDePerfil(sock, autor),
    ogg,
    seconds,
  });
  const webpFinal = SA.reemplazarExifEnWebp(webp, 'QC audio', 'QC');
  await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, webpFinal, ogg, seconds, true);
  try { AudioSticker.guardarOggPorContenido(U.sha256Hex(webpFinal), ogg, seconds); } catch (e) { console.error('[QC-RESPALDO]', e.message); }
}

module.exports = {
  name: 'qc',
  aliases: ['quote'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, getTarget, args, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const esPrincipal = U.esPrincipalReal(senderJid, senderPn);

    // Destino por número (aunque no esté en el grupo): !qc +59174579279 "alias" mensaje
    const numeroArg = args[0] && esPrincipal && NUMERO_ARG.test(args[0]) ? args[0] : null;
    let target = getTarget();
    let alias = null;
    let restoArgs = args;
    if (numeroArg) {
      const jid = `${numeroArg.replace(/\D/g, '')}@s.whatsapp.net`;
      const [registro] = await sock.onWhatsApp(jid).catch(() => []);
      if (!registro?.exists) return reply({ text: '❌ Ese número no está registrado en WhatsApp.' });
      target = registro.jid;
      // El alias entre comillas sustituye al número visible; sin alias se usa el nombre guardado
      const m = args.slice(1).join(' ').match(/^["“«]([^"”»]+)["”»]\s*([\s\S]*)$/);
      if (m) {
        alias = m[1].trim() || null;
        restoArgs = m[2].split(/\s+/).filter(Boolean);
      } else {
        restoArgs = args.slice(1);
      }
    }
    const textoArgs = restoArgs.filter(a => !a.startsWith('@')).join(' ').trim();
    const citado = ctx?.quotedMessage;
    const textoCitado = citado?.conversation || citado?.extendedTextMessage?.text || '';
    const textoNumero = numeroArg ? (textoArgs || (citado?.audioMessage ? '' : textoCitado)) : textoArgs;

    // Solo la dueña principal puede crear uno personalizado: !qc @usuario mensaje / !qc +número "alias" mensaje
    if (target && textoNumero && esPrincipal && !(numeroArg && citado?.audioMessage)) {
      try {
        const webp = await tarjeta({
          nombre: alias || await nombreDe(sock, groupJid, target),
          texto: textoNumero,
          foto: await fotoDePerfil(sock, target),
        });
        return await reply({ sticker: webp });
      } catch (e) {
        console.error('[QC]', e.message);
        return reply({ text: '❌ No pude crear el sticker.' });
      }
    }

    if (citado?.audioMessage) {
      // Solo la dueña principal puede atribuir el audio a otro usuario con !qc @usuario
      const autorMostrado = target && esPrincipal ? target : null;
      try {
        return await qcAudio({ sock, msg, groupJid, citado, ctx, reply, autorMostrado, nombreFijo: alias });
      } catch (e) {
        console.error('[QC-AUDIO]', e.message);
        return reply({ text: '❌ No pude crear el sticker con audio.' });
      }
    }
    const texto = citado?.conversation || citado?.extendedTextMessage?.text || '';
    if (!texto) return reply({ text: 'Uso: responde a un mensaje de texto o a un audio con !qc' });

    const autor = ctx.participant || ctx.remoteJid || U.getSenderJid(msg);
    try {
      const webp = await tarjeta({
        nombre: await nombreDe(sock, groupJid, autor),
        texto,
        foto: await fotoDePerfil(sock, autor),
      });
      await reply({ sticker: webp });
    } catch (e) {
      console.error('[QC]', e.message);
      await reply({ text: '❌ No pude crear el sticker.' });
    }
  },
};
