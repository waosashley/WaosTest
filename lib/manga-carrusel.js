// Resultados de !buscarmanga en un carrusel con las portadas. «Elegir» sigue por !mangacaps.
const sharp = require('sharp');
const { prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { Carousel } = require('@qadeer-xtech/rich');
const U = require('./utils');

const POR_PAGINA = 10; // el máximo de tarjetas de un carrusel
const LADO = 800;
const MAX_BYTES = 10 * 1024 * 1024;
const CABECERAS = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)', referer: 'https://manhwaweb.com/' };

const recortar = (t, max) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

const neutra = texto => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${LADO}" height="${LADO}">
<rect width="100%" height="100%" fill="#1e1b4b"/>
<text x="50%" y="54%" text-anchor="middle" font-family="sans-serif" font-size="110" font-weight="bold" fill="#c7d2fe">${texto}</text>
</svg>`)).jpeg().toBuffer();

// Todas del mismo tamaño, con la portada entera sobre su propio fondo desenfocado
async function portada({ imagen, adulto }) {
  if (adulto) return neutra('+18');
  try {
    const r = await fetch(imagen, { headers: CABECERAS, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (Number(r.headers.get('content-length')) > MAX_BYTES) throw new Error('portada demasiado grande');
    const original = Buffer.from(await r.arrayBuffer());
    const [fondo, frente] = await Promise.all([
      sharp(original).resize(LADO, LADO, { fit: 'cover' }).blur(30).modulate({ brightness: 0.6 }).jpeg().toBuffer(),
      sharp(original).resize(LADO, LADO, { fit: 'inside' }).png().toBuffer(),
    ]);
    return await sharp(fondo).composite([{ input: frente }]).jpeg({ quality: 82 }).toBuffer();
  } catch (e) {
    console.error('[BUSCARMANGA] portada:', e.message);
    return neutra('Sin portada');
  }
}

async function tarjeta(sock, m) {
  const { imageMessage } = await prepareWAMessageMedia({ image: await portada(m) }, { upload: sock.waUploadToServer });
  const nota = Number(m.rating) ? ` · ⭐ ${Number(m.rating).toFixed(1)}` : '';
  return {
    header: { title: '', hasMediaAttachment: true, imageMessage },
    body: { text: `*${recortar(m.nombre, 60)}*` },
    footer: { text: `${m.tipo} · ${m.caps} caps${nota}` },
    nativeFlowMessage: {
      buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '✅ Elegir', id: U.aPrefijo(`!mangacaps ${m.id}`) }) }],
      messageParamsJson: '',
    },
  };
}

// lista: hasta POR_PAGINA resultados de lib/manga. mas: el comando que trae los siguientes, o null
async function enviarCarrusel(sock, groupJid, { query, pagina, lista, mas }) {
  await new Carousel(sock)
    .setBody(`📖 Resultados de *${query}*${pagina > 1 ? ` · página ${pagina}` : ''}\nDesliza y toca *Elegir* para ver sus capítulos.`)
    .setFooter(mas ? U.aPrefijo(`Más: ${mas}`) : 'ManhwaWeb')
    .addCard(await Promise.all(lista.map(m => tarjeta(sock, m))))
    .send(groupJid);
}

module.exports = { enviarCarrusel, POR_PAGINA };
