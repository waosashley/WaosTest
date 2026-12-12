// Palabras que no se buscan. Si una búsqueda las contiene, el comando no responde.
const PROHIBIDAS = ['porno', 'porn', 'gore', 'hentai', 'desnud', 'nude', 'nsfw', 'sexo', 'sex', 'xxx', 'rule34', 'pedofilia', 'zoofilia', 'necrofilia'];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MAX_INTENTOS = 5;

// Google Images (@bochilteam/scraper-images) devuelve 0 resultados; Bing sí expone las URLs en el campo murl.
async function buscarUrlsBing(query) {
  const res = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2`, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(15000),
  });
  const html = await res.text();
  const urls = [...html.matchAll(/murl&quot;:&quot;(https?:[^&]+)&quot;/g)].map(m => m[1]);
  return [...new Set(urls)].sort(() => Math.random() - 0.5);
}

async function descargarImagen(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) return null;
  const buffer = Buffer.from(await res.arrayBuffer());
  return buffer.length > 0 ? buffer : null;
}

module.exports = {
  name: 'imagen',
  aliases: ['img'],
  public: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query) return;
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const urls = await buscarUrlsBing(query);
      if (urls.length === 0) {
        console.warn(`[IMAGEN] sin resultados para "${query}"`);
        return;
      }
      for (const url of urls.slice(0, MAX_INTENTOS)) {
        const buffer = await descargarImagen(url).catch(() => null);
        if (buffer) {
          await reply({ image: buffer });
          return;
        }
      }
      console.warn(`[IMAGEN] ninguna imagen descargable para "${query}"`);
    } catch (e) {
      console.error('[IMAGEN]', e.message);
    }
  },
};
