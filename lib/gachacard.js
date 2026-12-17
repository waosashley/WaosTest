const fs = require('fs');
const { prepareWAMessageMedia, generateMessageIDV2 } = require('@whiskeysockets/baileys');
const G = require('./gacha');

// Envía todas las imágenes del personaje: una sola imagen se manda sola; varias van en un álbum (mismo mensaje agrupado).
async function enviarImagenes(sock, groupJid, p, { primerCaption, mentions = [], quoted } = {}) {
  const total = G.imagenesDe(p).length;
  const caption = i => (i === 0 && primerCaption) || `🖼️ *${p.nombre}* · imagen ${i + 1}/${total}`;
  const opts = quoted ? { quoted } : {};
  if (total === 1) {
    return sock.sendMessage(groupJid, { image: fs.readFileSync(G.rutaImagen(p, 0)), caption: caption(0), mentions }, opts);
  }
  const padre = await sock.sendMessage(groupJid, { album: { expectedImageCount: total } }, opts);
  for (let i = 0; i < total; i++) {
    await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p, i)),
      caption: caption(i),
      mentions: i === 0 ? mentions : [],
      albumParentKey: padre.key,
    }, opts);
  }
}

// Baileys 7.1.0 no soporta `interactive` en sendMessage: se arma el interactiveMessage a mano con relayMessage.
// Con varias imágenes, el álbum va primero y la tarjeta con "Reclamar" (solo texto) después.
// Devuelve el id del mensaje para registrar el roll.
async function enviarFicha(sock, groupJid, p, mentions) {
  const id = generateMessageIDV2(sock.user?.id);
  const multiple = G.imagenesDe(p).length > 1;
  if (multiple) await enviarImagenes(sock, groupJid, p, { mentions });
  const header = { title: '', hasMediaAttachment: false };
  if (!multiple) {
    const { imageMessage } = await prepareWAMessageMedia(
      { image: fs.readFileSync(G.rutaImagen(p, 0)) },
      { upload: sock.waUploadToServer }
    );
    Object.assign(header, { hasMediaAttachment: true, imageMessage });
  }
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header,
      body: { text: G.textoFicha(p) },
      nativeFlowMessage: {
        buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '💖 Reclamar', id: `!c ${id}` }) }],
      },
      contextInfo: { mentionedJid: mentions },
    },
  }, {
    messageId: id,
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }],
    }],
  });
  return id;
}

module.exports = { enviarFicha, enviarImagenes };
