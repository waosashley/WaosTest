const U = require('../lib/utils');
const SA = require('./sa');
const { metadatosPorDefecto } = require('../lib/stickermeta');
const VerUnaVez = require('../lib/verunavez');
const VOSticker = require('../lib/viewonce-sticker');

const USO = 'Uso: responde a una imagen, vídeo, GIF o sticker con *!s* para crear un sticker';

// Convierte imagen, vídeo/GIF (máximo 10 s) o sticker en sticker con los metadatos por defecto.
// Si el citado es de una sola vista y !sa viewonce está activo, lo resuelve igual.
module.exports = {
  name: 's',
  run: async ({ sock, msg, groupJid, senderJid, reply }) => {
    const chat = groupJid || senderJid || msg.key?.remoteJid;
    // Los citados de una sola vista primero por la caché: el nodo citado suele venir sin URL válida
    let q = null;
    if (VOSticker.activo(chat)) {
      const vo = await VerUnaVez.deCitado(VerUnaVez.contexto(msg));
      if (vo && vo.tipo !== 'audio') q = { type: vo.tipo, buffer: vo.buffer, media: null };
    }
    if (!q) q = U.getQuotedMedia(msg);
    if (!q || !['image', 'video', 'sticker'].includes(q.type)) return reply({ text: USO });

    try {
      const buffer = q.buffer || await SA.descargar(q.media, q.type);
      if (!buffer.length) return reply({ text: '❌ No se pudo descargar el archivo citado.' });
      const webp = q.type === 'sticker' ? buffer : await SA.visualAWebp(buffer, q.type === 'video');
      const { packname, author } = await metadatosPorDefecto(sock, groupJid, msg);
      await sock.sendMessage(groupJid, { sticker: SA.reemplazarExifEnWebp(webp, packname, author) }, { quoted: msg });
    } catch (e) {
      console.error('[S]', e);
      return reply({ text: '❌ No se pudo crear el sticker.' });
    }
  },
};
