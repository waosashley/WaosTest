const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const USO = 'Uso: responde a una imagen con *!topdf nombre* (sin el .pdf). Ej.: *!topdf tarea de mate*';
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_LADO = 5000;
const ANCHO = 595; // puntos: el ancho de un A4. El alto sale de la imagen, así no quedan márgenes

// La imagen puede venir como foto o como archivo
function imagenDe(m) {
  if (m?.imageMessage) return { media: m.imageMessage, tipo: 'image' };
  const doc = m?.documentMessage || m?.documentWithCaptionMessage?.message?.documentMessage;
  return /^image\//.test(doc?.mimetype || '') ? { media: doc, tipo: 'document' } : null;
}

const nombreArchivo = texto => `${texto.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  .replace(/(\s*\.pdf)+$/i, '').slice(0, 100).trim() || 'imagen'}.pdf`;

// PDF de una página con la imagen dentro como JPEG
async function aPdf(entrada) {
  const { data, info } = await sharp(entrada).rotate()
    .resize({ width: MAX_LADO, height: MAX_LADO, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' }).toColourspace('srgb')
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer({ resolveWithObject: true });
  const alto = Math.max(1, Math.round(ANCHO * info.height / info.width));
  const dibujo = `q ${ANCHO} 0 0 ${alto} 0 0 cm /I Do Q`;
  const objetos = [
    ['<</Type/Catalog/Pages 2 0 R>>'],
    ['<</Type/Pages/Kids[3 0 R]/Count 1>>'],
    [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ANCHO} ${alto}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`],
    [`<</Type/XObject/Subtype/Image/Width ${info.width}/Height ${info.height}/ColorSpace/${info.channels === 1 ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>`, data],
    [`<</Length ${dibujo.length}>>`, Buffer.from(dibujo)],
  ];
  const partes = [Buffer.from('%PDF-1.4\n')];
  let largo = partes[0].length;
  const poner = b => { partes.push(b); largo += b.length; };
  const sitios = objetos.map(([dic, flujo], i) => {
    const sitio = largo;
    poner(Buffer.from(`${i + 1} 0 obj\n${dic}\n`));
    if (flujo) { poner(Buffer.from('stream\n')); poner(flujo); poner(Buffer.from('\nendstream\n')); }
    poner(Buffer.from('endobj\n'));
    return sitio;
  });
  const n = objetos.length + 1;
  const tabla = largo;
  poner(Buffer.from(`xref\n0 ${n}\n0000000000 65535 f \n${sitios.map(s => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${tabla}\n%%EOF\n`));
  return Buffer.concat(partes);
}

module.exports = {
  name: 'topdf',
  public: true,
  aPdf,
  nombreArchivo,
  run: async ({ msg, args, reply }) => {
    const imagen = imagenDe(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage) || imagenDe(msg.message);
    if (!imagen) return reply({ text: USO });
    if (Number(imagen.media.fileLength || 0) > MAX_BYTES) return reply({ text: '⚠️ Esa imagen pesa demasiado (máximo 40 MB).' });
    try {
      const partes = [];
      for await (const c of await downloadContentFromMessage(imagen.media, imagen.tipo)) partes.push(c);
      await reply({ document: await aPdf(Buffer.concat(partes)), mimetype: 'application/pdf', fileName: nombreArchivo(args.join(' ')) });
    } catch (e) {
      console.error('[TOPDF]', e.message);
      await reply({ text: '❌ No pude convertir esa imagen en PDF.' });
    }
  },
};
