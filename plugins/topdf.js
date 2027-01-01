const sharp = require('sharp');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const VO = require('../lib/viewonce-sticker');
const { partesComando } = require('../lib/ruta-comandos');

const USO = 'Uso: responde a una imagen con *!topdf nombre* (sin el .pdf). Ej.: *!topdf tarea de mate*\nPara juntar varias: *!topdf multi nombre*';
const PESADA = '⚠️ Esa imagen pesa demasiado (máximo 40 MB).';
const MAX_BYTES = 40 * 1024 * 1024;
const MAX_LADO = 5000;
const LADO_MULTI = 2500; // con varias, para que el archivo no pese tanto
const MAX_PAGINAS = 30;
const MAX_SESIONES = 10;
const CADUCA_MS = 10 * 60e3;
const ANCHO = 595; // puntos: el ancho de un A4. El alto sale de la imagen, así no quedan márgenes

// La imagen puede venir como foto o como archivo
function imagenDe(m) {
  if (m?.imageMessage && !m.imageMessage.viewOnce) return { media: m.imageMessage, tipo: 'image' };
  const doc = m?.documentMessage || m?.documentWithCaptionMessage?.message?.documentMessage;
  return /^image\//.test(doc?.mimetype || '') ? { media: doc, tipo: 'document' } : null;
}

const nombreArchivo = texto => `${texto.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  .replace(/(\s*\.pdf)+$/i, '').slice(0, 100).trim() || 'imagen'}.pdf`;

const aJpeg = async (entrada, lado) => {
  const { data, info } = await sharp(entrada).rotate()
    .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' }).toColourspace('srgb')
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer({ resolveWithObject: true });
  return { data, ancho: info.width, alto: info.height, gris: info.channels === 1 };
};

// PDF con una imagen por página, metida como JPEG. Los objetos 1 y 2 son el catálogo y la lista de páginas; luego van 3 por página
function componer(imagenes) {
  const objetos = [
    ['<</Type/Catalog/Pages 2 0 R>>'],
    [`<</Type/Pages/Kids[${imagenes.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]/Count ${imagenes.length}>>`],
  ];
  for (const { data, ancho, alto, gris } of imagenes) {
    const id = objetos.length + 1, h = Math.max(1, Math.round(ANCHO * alto / ancho));
    const dibujo = `q ${ANCHO} 0 0 ${h} 0 0 cm /I Do Q`;
    objetos.push(
      [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ANCHO} ${h}]/Resources<</XObject<</I ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`],
      [`<</Type/XObject/Subtype/Image/Width ${ancho}/Height ${alto}/ColorSpace/${gris ? 'DeviceGray' : 'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode/Length ${data.length}>>`, data],
      [`<</Length ${dibujo.length}>>`, Buffer.from(dibujo)]);
  }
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

const aPdf = async (...entradas) => componer(await Promise.all(entradas.map(e => aJpeg(e, MAX_LADO))));

const bajar = async ({ media, tipo, buffer }) => {
  if (buffer) return buffer;
  const partes = [];
  for await (const c of await downloadContentFromMessage(media, tipo)) partes.push(c);
  return Buffer.concat(partes);
}
const pesaDemasiado = ({ media }) => Number(media.fileLength || 0) > MAX_BYTES;
const citada = msg => imagenDe(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
// Un citado de una sola vista se resuelve por la caché (el nodo citado no se puede descargar)
const citadaViewOnce = async (msg, chat) => {
  const vo = await VO.citado(msg, chat, { incluirAudio: false });
  return vo ? { media: null, tipo: 'image', buffer: vo.buffer } : null;
};
const primeraImagen = async (msg, chat) => {
  if (!VO.esCitadaViewOnce(msg)) return citada(msg); // camino rápido sincrónico: no rompe carreras con las sesiones
  return (await citadaViewOnce(msg, chat)) || citada(msg);
};
const documento = (pdf, nombre) => ({ document: pdf, mimetype: 'application/pdf', fileName: nombreArchivo(nombre) });

// El comando escrito en el pie de una foto o de un archivo, o null
function pieDeFoto(msg) {
  const m = msg.message?.ephemeralMessage?.message || msg.message;
  const doc = m?.documentMessage || m?.documentWithCaptionMessage?.message?.documentMessage;
  const texto = U.normalizarComando(m?.imageMessage?.caption || doc?.caption || '');
  return partesComando(texto, U.getPrefix())?.command === 'topdf' ? texto : null;
}

// ---- !topdf multi: cada quien junta sus imágenes respondiéndoles con el número de página ----
const sesiones = new Map(); // `${chat}:${persona}` → { nombre, paginas: Map(número → promesa del JPEG), caduca }
const clave = (chat, persona) => `${chat}:${persona}`;

function renovar(id, avisar) {
  const s = sesiones.get(id);
  clearTimeout(s.caduca);
  s.caduca = setTimeout(() => {
    sesiones.delete(id);
    Promise.resolve(avisar({ text: `⌛ Se cerró tu PDF *${nombreArchivo(s.nombre)}* por llevar 10 minutos sin cambios.` })).catch(() => {});
  }, CADUCA_MS);
  s.caduca.unref();
}

async function poner(id, numero, imagen, { sock, chat, msg, reply }) {
  if (numero < 1 || numero > MAX_PAGINAS) return reply({ text: `⚠️ El número va del 1 al ${MAX_PAGINAS}.` });
  if (pesaDemasiado(imagen)) return reply({ text: PESADA });
  const { paginas } = sesiones.get(id);
  // Se apunta antes de descargar: si llega «listo» mientras tanto, la espera
  const jpeg = bajar(imagen).then(b => aJpeg(b, LADO_MULTI));
  paginas.set(numero, jpeg);
  renovar(id, reply);
  try {
    await jpeg;
    await sock.sendMessage(chat, { react: { text: '✅', key: msg.key } }).catch(() => {});
  } catch (e) {
    console.error('[TOPDF]', e.message);
    if (paginas.get(numero) === jpeg) paginas.delete(numero);
    await reply({ text: `❌ No pude leer la imagen ${numero}. Prueba a reenviarla y respóndele otra vez.` });
  }
}

async function terminar(id, reply) {
  const s = sesiones.get(id);
  if (!s.paginas.size) return reply({ text: 'Aún no hay imágenes. Responde a cada una con su número: 1, 2, 3…' });
  const orden = [...s.paginas].sort((a, b) => a[0] - b[0]);
  clearTimeout(s.caduca);
  sesiones.delete(id);
  const listas = await Promise.allSettled(orden.map(p => p[1]));
  const faltan = orden.filter((_, i) => listas[i].status === 'rejected').map(p => p[0]);
  const buenas = listas.filter(l => l.status === 'fulfilled').map(l => l.value);
  if (!buenas.length) return reply({ text: '❌ No pude leer ninguna de las imágenes.' });
  await reply(documento(componer(buenas), s.nombre));
  if (faltan.length) await reply({ text: `⚠️ No pude leer: ${faltan.join(', ')}. El PDF va sin ellas.` });
}

// Mensajes sin comando de quien tiene un PDF abierto. true = era para esto
async function checkAnswer(sock, chat, persona, msg, text) {
  const id = clave(chat, persona);
  if (!sesiones.has(id)) return false;
  const t = text.trim().toLowerCase();
  const reply = c => sock.sendMessage(chat, c, { quoted: msg });
  if (t === 'listo') { await terminar(id, reply); return true; }
  // Sin await en el camino común: registar la página sincrónicamente evita carreras con la sesión
  let imagen = false;
  if (/^\d{1,3}$/.test(t)) {
    imagen = VO.esCitadaViewOnce(msg) ? (await citadaViewOnce(msg, chat)) || citada(msg) : citada(msg);
  }
  if (!imagen) return false;
  await poner(id, Number(t), imagen, { sock, chat, msg, reply });
  return true;
}

module.exports = {
  name: 'topdf',
  public: true,
  enPrivado: true,
  aPdf,
  nombreArchivo,
  checkAnswer,
  abierta: (chat, persona) => sesiones.has(clave(chat, persona)),
  pieDeFoto,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    const id = clave(groupJid, senderJid);
    const sub = (args[0] || '').toLowerCase();
    const imagen = await primeraImagen(msg, groupJid) || imagenDe(msg.message);
    const abierta = sesiones.has(id);
    try {
      if (sub === 'multi') {
        if (abierta) return reply({ text: U.aPrefijo('Ya tienes un PDF abierto. Ciérralo con *!topdf listo* o *!topdf cancelar*.') });
        if (sesiones.size >= MAX_SESIONES) return reply({ text: '⚠️ Hay demasiados PDF abiertos ahora mismo. Prueba en unos minutos.' });
        const nombre = args.slice(1).join(' ');
        sesiones.set(id, { nombre, paginas: new Map() });
        renovar(id, reply);
        return reply({ text: U.aPrefijo(`📄 *${nombreArchivo(nombre)}*\n\nResponde a cada imagen con su número de página: *1*, *2*, *3*…\nSi repites un número, se cambia esa página.\n\nPara terminar escribe *listo*. Para dejarlo, *!topdf cancelar*.`) });
      }
      if (abierta && args.length === 1) {
        if (sub === 'listo') return await terminar(id, reply);
        if (sub === 'cancelar') {
          clearTimeout(sesiones.get(id).caduca);
          sesiones.delete(id);
          return reply({ text: '🚫 PDF cancelado.' });
        }
        if (imagen && /^\d{1,3}$/.test(sub)) return await poner(id, Number(sub), imagen, { sock, chat: groupJid, msg, reply });
      }
      if (!imagen) return reply({ text: U.aPrefijo(USO) });
      if (pesaDemasiado(imagen)) return reply({ text: PESADA });
      await reply(documento(await aPdf(await bajar(imagen)), args.join(' ')));
    } catch (e) {
      console.error('[TOPDF]', e.message);
      await reply({ text: '❌ No pude hacer el PDF.' });
    }
  },
};
