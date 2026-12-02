const { effects, generar } = require('../lib/textpro');

const SEP = '|';

module.exports = {
  name: 'logos',
  aliases: ['logo', 'logos2'],
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) => {
    const [efecto, ...resto] = args;
    if (!efecto) {
      const lista = effects.map((e) => e.title).join('\n💜 !logos ');
      return reply({
        text: `🤍 Uso: *!logos efecto texto*\n💫 Ejemplo: *!logos American-flag-3D GataBot*\nPara dos líneas separa con |: *!logos Wolf-Logo-Galaxy GataBot|GataDios*\n\n✨ *Lista de logos*\n💜 !logos ${lista}`,
      });
    }

    const elegido = effects.find((e) => e.title.toLowerCase() === efecto.toLowerCase());
    if (!elegido) return reply({ text: `❌ El logo *${efecto}* no está en la lista. Usa *!logos* sin argumentos para verla.` });

    let textos = resto.join(' ').trim();
    textos = textos.includes(SEP) ? textos.split(SEP).map((t) => t.trim()) : [textos];
    if (!textos[0]) {
      return reply({ text: `✏️ Escribe el texto: *!logos ${elegido.title} texto1${SEP}texto2*` });
    }

    await reply({ text: '⏳ Generando logo, puede tardar un poco...' });
    try {
      const res = await generar(elegido.url, textos);
      if (!res.status || !res.image) throw new Error('respuesta sin imagen');
      await sock.sendMessage(groupJid, {
        image: { url: res.image },
        caption: `✅ *¡AQUÍ ESTÁ TU LOGO!*\n🔆 *EFECTO: ${elegido.title}*`,
      }, { quoted: msg });
    } catch (e) {
      await reply({ text: `❌ Falló la generación del logo. Intenta de nuevo más tarde. (${e.message})` });
    }
  },
};
