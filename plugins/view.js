const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const NoViewOnce = require('../lib/noviewonce');

const USO = 'Uso: responde a una imagen o vídeo de ver una vez con *!view* para reenviarlo normal.';

function desenvolver(mensaje) {
  let m = mensaje;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2 || m?.viewOnceMessageV2Extension) {
    m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension).message;
  }
  return m;
}

async function descargar(media, tipo) {
  const stream = await downloadContentFromMessage(media, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

module.exports = {
  name: 'view',
  run: async ({ msg, groupJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    // Preferimos la copia que llegó al bot: la cita no siempre trae el medio descargable
    const guardado = ctx?.stanzaId ? desenvolver(NoViewOnce.obtenerViewOnce(groupJid, ctx.stanzaId)) : null;
    const citado = guardado || desenvolver(ctx?.quotedMessage);
    const tipo = citado?.imageMessage ? 'image' : citado?.videoMessage ? 'video' : null;
    if (!tipo) return reply({ text: USO });

    const media = citado[`${tipo}Message`];
    try {
      const buffer = await descargar(media, tipo);
      const caption = media.caption || undefined;
      const contenido = tipo === 'image'
        ? { image: buffer, caption }
        : { video: buffer, caption, mimetype: media.mimetype || 'video/mp4' };
      await reply(contenido);
    } catch (e) {
      console.error('[VIEW]', e);
      await reply({ text: `❌ No pude recuperar el archivo de ver una vez. (${String(e.message || e).slice(0, 120)})` });
    }
  },
};
