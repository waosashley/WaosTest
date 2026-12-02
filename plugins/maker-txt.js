const { effects, generar } = require('../lib/textpro');

const EFECTO = effects.find((e) => e.title === 'Write-text-on-foggy-window');

module.exports = {
  name: 'txt',
  aliases: ['escribir', 'escribe'],
  public: true,
  run: async ({ msg, args, reply }) => {
    const citado = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const texto = args.join(' ').trim() || citado?.conversation || citado?.extendedTextMessage?.text || '';
    if (!texto) return reply({ text: 'Uso: !txt <texto>  (o responde a un mensaje con !txt)' });

    await reply({ text: '⏳ Generando imagen, puede tardar un poco...' });
    try {
      const res = await generar(EFECTO.url, [texto]);
      if (!res.status || !res.image) throw new Error('respuesta sin imagen');
      await reply({ image: { url: res.image }, caption: '✍🏻 ¡Está listo!' });
    } catch (e) {
      await reply({ text: `❌ No pude generar la imagen. Intenta más tarde. (${e.message})` });
    }
  },
};
