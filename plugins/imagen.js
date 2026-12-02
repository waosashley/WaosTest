const USO = 'Uso: *!imagen descripción de la imagen* (en inglés da mejores resultados).';

module.exports = {
  name: 'imagen',
  aliases: ['img', 'generar'],
  public: true,
  run: async ({ args, reply }) => {
    const prompt = args.join(' ').trim();
    if (!prompt) return reply({ text: USO });

    const apiKey = process.env.POLLINATIONS_API_KEY;
    if (!apiKey) return reply({ text: '❌ Falta la variable de entorno POLLINATIONS_API_KEY para usar !imagen.' });

    await reply({ text: '🎨 Generando imagen, puede tardar un poco...' });
    try {
      const res = await fetch(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const imagen = Buffer.from(await res.arrayBuffer());
      await reply({ image: imagen, caption: `🖼️ ${prompt}` });
    } catch (e) {
      await reply({ text: `❌ No pude generar la imagen. (${e.message})` });
    }
  },
};
