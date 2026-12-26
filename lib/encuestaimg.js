const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const sharp = require('sharp');
const U = require('./utils');
const Caras = require('./caras');
const { INTERIOR } = require('./stickerdibujo');

// Encuesta con una foto por opción, como las de los canales. En los grupos también se ven, aunque tardan un poco en aparecer.
const PERSONAJES = [['Saori', 'saoriglobo.png'], ['Ashppie', 'ashppieglobo.png'], ['Cloe', 'cloe.png'], ['Kenia', 'keniaglobo.png'], ['Mini Kenia', 'mkenia.png'], ['Punky', 'punkyglobo.png'], ['Verónica', 'veronicaglobo.png']];
const LADO = 1024;
const hechas = new Map(); // personaje -> Promise<Buffer>

// Vuelve a codificar la imagen: así tampoco viajan los datos de la foto (lugar, cámara)
const prepararFoto = datos => sharp(datos, { limitInputPixels: 50e6 }).rotate().resize(LADO, LADO, { fit: 'inside', withoutEnlargement: true })
  .flatten({ background: '#fff' }).jpeg({ quality: 82 }).toBuffer();

function personaje(i) {
  if (!Object.hasOwn(PERSONAJES, i)) return null;
  if (!hechas.has(i)) {
    const p = Caras.recortar(fs.readFileSync(path.join(U.PLANTILLAS_DIR, PERSONAJES[i][1])), INTERIOR).then(prepararFoto);
    p.catch(() => hechas.delete(i));
    hechas.set(i, p);
  }
  return hechas.get(i);
}

// opciones: [{ nombre, foto: Buffer jpeg }]. Devuelve cuántas fotos no llegaron a enviarse.
async function enviar(sock, jid, { pregunta, opciones, varias = false }) {
  const encuesta = await sock.sendMessage(jid, { poll: {
    name: pregunta, values: opciones.map(o => o.nombre), selectableCount: varias ? 0 : 1,
    contentType: 'IMAGE', optionImageHashes: opciones.map(o => createHash('sha256').update(o.foto).digest()), // con esto WhatsApp une cada foto a su opción
  } });
  const mandar = o => sock.sendMessage(jid, { image: o.foto, mimetype: 'image/jpeg', caption: o.nombre, association: { type: 'MEDIA_POLL', parent: encuesta.key } });
  const r = await Promise.allSettled(opciones.map(o => mandar(o).catch(() => mandar(o))));
  for (const x of r) if (x.reason) console.error('[ENCUESTAIMG]', x.reason.message);
  return r.filter(x => x.reason).length;
}

module.exports = { PERSONAJES: PERSONAJES.map(p => p[0]), prepararFoto, personaje, enviar };
