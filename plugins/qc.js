const sharp = require('sharp');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

const TAM = 512;
const CHARS_LINEA = 26;
const LINEA_PX = 34;

// Quita solo caracteres sin glifo posible (surrogates sueltos, área privada); las tipografías Unicode se dibujan con la fuente.
function normalizar(texto) {
  return String(texto).replace(/[\p{Cs}\p{Co}]/gu, '');
}

const FUENTE = "'DejaVu Sans', 'Noto Sans', 'Noto Color Emoji', 'Liberation Sans', Arial, sans-serif";

function escXml(texto) {
  return texto.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}

// Parte el texto en líneas de CHARS_LINEA caracteres, respetando saltos de línea y palabras.
function envolver(texto) {
  const lineas = [];
  for (const parrafo of texto.split('\n')) {
    let actual = '';
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      // Se cuenta por code points (Array.from) para no partir emojis ni letras astrales.
      let trozo = Array.from(palabra);
      while (trozo.length > CHARS_LINEA) {
        if (actual) { lineas.push(actual); actual = ''; }
        lineas.push(trozo.slice(0, CHARS_LINEA).join(''));
        trozo = trozo.slice(CHARS_LINEA);
      }
      const texto = trozo.join('');
      if (!actual) actual = texto;
      else if (Array.from(actual + ' ' + texto).length <= CHARS_LINEA) actual += ' ' + texto;
      else { lineas.push(actual); actual = texto; }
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

module.exports = {
  name: 'qc',
  aliases: ['quote'],
  public: true,
  run: async ({ sock, msg, senderJid, senderPn, getTarget, args, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    const target = getTarget();
    const textoArgs = args.filter(a => !a.startsWith('@')).join(' ').trim();

    // Solo la dueña principal puede crear uno personalizado: !qc @usuario mensaje
    if (target && textoArgs && U.esPrincipalReal(senderJid, senderPn)) {
      try {
        const webp = await tarjeta({
          nombre: (await Nombres.obtener(sock, target)) || `+${U.userNum(target)}`,
          texto: textoArgs,
          foto: await fotoDePerfil(sock, target),
        });
        return await reply({ sticker: webp });
      } catch (e) {
        console.error('[QC]', e.message);
        return reply({ text: '❌ No pude crear el sticker.' });
      }
    }

    const citado = ctx?.quotedMessage;
    const texto = citado?.conversation || citado?.extendedTextMessage?.text || '';
    if (!texto) return reply({ text: 'Uso: responde a un mensaje de texto con !qc' });

    const autor = ctx.participant || ctx.remoteJid || U.getSenderJid(msg);
    try {
      const webp = await tarjeta({
        nombre: (await Nombres.obtener(sock, autor)) || `+${U.userNum(autor)}`,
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
