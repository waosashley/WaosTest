const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const sharp = require('sharp');
const U = require('../lib/utils');
const Caras = require('../lib/caras');
const { INTERIOR } = require('../lib/stickerdibujo');

// PRUEBA: encuesta con una foto por opción, como las de los canales. No está confirmado que WhatsApp las muestre en grupos.
const OPCIONES = [['Saori', 'saoriglobo.png'], ['Cloe', 'cloe.png'], ['Kenia', 'keniaglobo.png'], ['Punky', 'punkyglobo.png']];

async function foto(archivo) {
  const cara = await Caras.recortar(fs.readFileSync(path.join(U.PLANTILLAS_DIR, archivo)), INTERIOR);
  return sharp(cara).jpeg({ quality: 85 }).toBuffer();
}

module.exports = {
  name: 'encuestaimg',
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 !encuestaimg está en pruebas: solo para la dueña y los owners.' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !encuestaimg solo funciona en grupos.' });
    try {
      const fotos = await Promise.all(OPCIONES.map(([, archivo]) => foto(archivo)));
      const encuesta = await sock.sendMessage(groupJid, { poll: {
        name: args.join(' ').trim().slice(0, 200) || '¿Quién es tu favorita?', values: OPCIONES.map(([nombre]) => nombre), selectableCount: 1,
        contentType: 'IMAGE', optionImageHashes: fotos.map(f => createHash('sha256').update(f).digest()), // con esto WhatsApp une cada foto a su opción
      } }, { quoted: msg });
      for (const [i, image] of fotos.entries()) {
        await sock.sendMessage(groupJid, { image, mimetype: 'image/jpeg', caption: OPCIONES[i][0], association: { type: 'MEDIA_POLL', parent: encuesta.key } });
      }
    } catch (e) {
      console.error('[ENCUESTAIMG]', e.message);
      await reply({ text: `❌ No pude enviar la encuesta con imágenes. (${e.message})` });
    }
  },
};
