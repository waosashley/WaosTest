const fs = require('fs');
const { prepareWAMessageMedia, generateMessageIDV2 } = require('@whiskeysockets/baileys');
const G = require('./gacha');

// Baileys 7.1.0 no soporta `interactive` en sendMessage: se arma el interactiveMessage a mano con relayMessage.
// Devuelve el id del mensaje para registrar el roll.
async function enviarFicha(sock, groupJid, p, mentions) {
  const id = generateMessageIDV2(sock.user?.id);
  const { imageMessage } = await prepareWAMessageMedia(
    { image: fs.readFileSync(G.rutaImagen(p)) },
    { upload: sock.waUploadToServer }
  );
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: '', hasMediaAttachment: true, imageMessage },
      body: { text: G.textoFicha(p) },
      nativeFlowMessage: {
        buttons: [{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '💖 Reclamar', id: '!c' }) }],
      },
      contextInfo: { mentionedJid: mentions },
    },
  }, { messageId: id });
  return id;
}

module.exports = { enviarFicha };
