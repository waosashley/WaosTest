const fs = require('fs');
const { prepareWAMessageMedia, generateMessageIDV2 } = require('@whiskeysockets/baileys');
const G = require('./gacha');

// Baileys 7.1.0 no soporta `interactive` en sendMessage: se arma el interactiveMessage a mano con relayMessage.
// Devuelve el id del mensaje para registrar el roll.
async function enviarFicha(sock, groupJid, p, mentions) {
  const id = generateMessageIDV2(sock.user?.id);
  const { imageMessage } = await prepareWAMessageMedia(
    { image: fs.readFileSync(G.rutaImagen(p, 0)) },
    { upload: sock.waUploadToServer }
  );
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: '', hasMediaAttachment: true, imageMessage },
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
  const total = G.imagenesDe(p).length;
  for (let i = 1; i < total; i++) {
    await sock.sendMessage(groupJid, {
      image: fs.readFileSync(G.rutaImagen(p, i)),
      caption: `🖼️ *${p.nombre}* · imagen ${i + 1}/${total}`,
    });
  }
  return id;
}

module.exports = { enviarFicha };
