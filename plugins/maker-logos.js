const { effects, generar } = require('../lib/textpro');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36';

module.exports = {
  name: 'logo',
  aliases: ['logos'],
  public: true,
  run: async ({ args, reply }) => {
    const [efecto, ...resto] = args;
    if (!efecto) {
      const titulos = effects.map(e => e.title).join('\n• ');
      return reply({ text: `Uso: !logo <efecto> <texto1 | texto2>\nEfectos disponibles:\n• ${titulos}` });
    }
    const seleccionado = effects.find(e => e.title.toLowerCase() === efecto.toLowerCase());
    if (!seleccionado) return reply({ text: `❌ No conozco el efecto "${efecto}". Escribe !logo para ver la lista.` });

    const textos = resto.join(' ').split('|').map(t => t.trim()).filter(Boolean);
    if (textos.length === 0) return reply({ text: `Uso: !logo ${seleccionado.title} <texto>` });

    await reply({ text: '⏳ Generando logo, puede tardar un poco...' });
    try {
      const res = await generar(seleccionado.url, textos);
      if (!res.status || !res.image) throw new Error('respuesta sin imagen');
      const img = await fetch(res.image, {
        headers: { 'User-Agent': UA, Referer: seleccionado.url, Accept: 'image/*,*/*;q=0.8' },
        signal: AbortSignal.timeout(20000),
      });
      const buffer = Buffer.from(await img.arrayBuffer());
      if (!img.ok || buffer.length === 0) throw new Error('no pude descargar la imagen');
      await reply({ image: buffer, caption: `🎨 Efecto: ${seleccionado.title}` });
    } catch (e) {
      await reply({ text: `❌ No pude generar el logo. Intenta más tarde. (${e.message})` });
    }
  },
};
