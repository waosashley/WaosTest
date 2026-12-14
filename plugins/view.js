const fs = require('fs');
const NoViewOnce = require('../lib/noviewonce');

const USO = 'Uso: responde a una imagen o vídeo de ver una vez con *!view* para reenviarlo normal.';
const NO_CAPTURADO = '❌ No tengo guardado ese archivo de ver una vez (llegó antes del cambio o no se pudo descargar al llegar).';

module.exports = {
  name: 'view',
  run: async ({ msg, groupJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    if (!ctx?.quotedMessage) return reply({ text: USO });

    const guardado = ctx.stanzaId ? NoViewOnce.obtenerViewOnce(groupJid, ctx.stanzaId) : null;
    console.log('[VIEW-DIAG] resultado', groupJid, 'stanzaId:', ctx.stanzaId, guardado ? `enviando ${guardado.tipo}` : 'sin copia');
    if (!guardado) return reply({ text: NO_CAPTURADO });

    try {
      const buffer = await fs.promises.readFile(guardado.ruta);
      const caption = guardado.caption || undefined;
      const contenido = guardado.tipo === 'image'
        ? { image: buffer, caption }
        : { video: buffer, caption, mimetype: guardado.mimetype || 'video/mp4' };
      await reply(contenido);
    } catch (e) {
      console.error('[VIEW]', e);
      await reply({ text: `❌ No pude enviar el archivo de ver una vez. (${String(e.message || e).slice(0, 120)})` });
    }
  },
};
