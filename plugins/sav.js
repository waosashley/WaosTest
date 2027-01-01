const U = require('../lib/utils');
const { crearStickerDeVideo } = require('./sa');
const VO = require('../lib/viewonce-sticker');

module.exports = {
  name: 'sav',
  public: true,
  aliases: ['stickeraudiovideo'],
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    const chat = groupJid || senderJid || msg.key?.remoteJid;
    const esVO = VO.esCitadaViewOnce(msg);
    const vo = esVO ? await VO.citado(msg, chat, { incluirAudio: false }) : null;
    if (esVO && !vo) return reply({ text: '❌ Responde a un vídeo con *!sav*.' }); // interruptor apagado ⇒ ignoramos
    const q = (vo?.type === 'video' ? vo : null) || (!esVO && U.getQuotedMedia(msg));
    if (q?.type !== 'video') return reply({ text: '❌ Responde a un vídeo con *!sav*.' });

    try {
      await crearStickerDeVideo({ sock, msg, groupJid, args, reply, q });
    } catch (e) {
      console.error('[SAV]', e);
      return reply({ text: `❌ Error al crear el sticker con audio: ${String(e.message || e).slice(0, 120)}` });
    }
  },
};
