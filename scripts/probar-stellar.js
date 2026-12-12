// Prueba los comandos de Stellarwa contra la API real (consume cuota de tu clave).
// Uso: STELLARWA_KEY=tu_clave node scripts/probar-stellar.js [--solo=nombre1,nombre2] [--nsfw] [--mantenimiento]
const COMANDOS = require('../lib/stellarwa-comandos');
const { consultar } = require('../lib/stellarwa');

const IMAGEN = 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg';
const AUDIO = 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';
const PAUSA_MS = 1500;

// Textos de prueba por comando; los que no estén usan PREDETERMINADO
const MUESTRAS = {
  acortar: 'https://example.com',
  tinyurl: 'https://example.com',
  deezer: 'https://www.deezer.com/track/3135556',
  facebook: 'https://www.facebook.com/watch/?v=10153231379946729',
  mfinfo: 'https://www.mediafire.com/file/abc123/test.zip/file',
  soundcloud: 'https://soundcloud.com/forss/flickermood',
  spotify: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
  threads: 'https://www.threads.net/@zuck/post/C2xr2WwPrzE',
  tiktok: 'https://www.tiktok.com/@tiktok/video/7106594312292453675',
  tiktokmp3: 'https://www.tiktok.com/@tiktok/video/7106594312292453675',
  tiktokv2: 'https://www.tiktok.com/@tiktok/video/7106594312292453675',
  twitter: 'https://x.com/jack/status/20',
  ytplay: 'never gonna give you up',
  stickerly: 'gatos',
  stickerlydetalle: 'https://sticker.ly/s/XXXXXX',
  githubstalk: 'octocat',
  telegramstalk: 'telegram',
  buscarapk: 'whatsapp',
  buscarcosplay: 'naruto',
  buscardeezer: 'bad bunny',
  buscarfacebook: 'gatos',
  buscarinstagram: 'gatos',
  buscarpinterest: 'gatos',
  buscarpinterestvideo: 'gatos',
  buscarsoundcloud: 'bad bunny',
  buscarspotify: 'bad bunny',
  buscartiktok: 'gatos',
  buscarwallpaper: 'naruto',
  buscaryt: 'gatos',
  brat: 'hola mundo',
  pais: 'peru',
  emojimix: '😂+🥰',
  hostinfo: 'example.com',
  letra: 'bohemian rhapsody',
  npm: 'axios',
  stickerquote: 'hola mundo',
  ssweb: 'https://example.com',
  traducir: 'hello world',
  newsletter: 'https://whatsapp.com/channel/0029VaAn6rcEVnW6ILx4Z12L',
  animedl: 'naruto',
  episodio: 'naruto | 1',
  interaccion: 'hug',
  nsfwinteraccion: 'hug',
  chatgpt: 'hola, ¿cómo estás?',
  gptprompt: 'hola, ¿cómo estás?',
  gemini: 'hola, ¿cómo estás?',
};
const PREDETERMINADO = 'test';

function construir(c) {
  const params = { ...c.extra };
  if (c.dosParams) {
    const [a, b] = (MUESTRAS[c.name] || 'naruto | 1').split('|').map(s => s.trim());
    params[c.dosParams[0]] = a;
    params[c.dosParams[1]] = b;
  } else if (c.param) {
    params[c.param] = c.media === 'audio' ? AUDIO : (c.media === 'image' ? IMAGEN : (MUESTRAS[c.name] ?? PREDETERMINADO));
  }
  if (c.avatar) params[c.avatar] = IMAGEN;
  if (c.avatares) for (const p of c.avatares) params[p] = IMAGEN;
  if (c.grupo) {
    params.guildName = 'Grupo de prueba';
    params.guildIcon = IMAGEN;
  }
  return params;
}

function resumir(resultado) {
  if (resultado.buffer) return `archivo ${resultado.mimetype} (${resultado.buffer.length} bytes)`;
  return JSON.stringify(resultado.json).slice(0, 160);
}

const argumentos = process.argv.slice(2);
const filtro = argumentos.find(a => a.startsWith('--solo='))?.slice('--solo='.length).split(',');
const incluirNsfw = argumentos.includes('--nsfw');
const incluirMantenimiento = argumentos.includes('--mantenimiento');

const lista = COMANDOS.filter(c =>
  (!filtro || filtro.includes(c.name)) &&
  (incluirNsfw || !c.nsfw) &&
  (incluirMantenimiento || !c.mantenimiento)
);

(async () => {
  if (!process.env.STELLARWA_KEY) {
    console.error('Falta STELLARWA_KEY en el entorno.');
    process.exit(1);
  }
  console.log(`Probando ${lista.length} comandos...\n`);
  let ok = 0;
  for (const c of lista) {
    const params = construir(c);
    try {
      const resultado = await consultar(c.ruta, params);
      ok++;
      console.log(`OK   !${c.name} ${c.ruta} → ${resumir(resultado)}`);
    } catch (e) {
      console.log(`FAIL !${c.name} ${c.ruta} → ${e.message}  [params: ${JSON.stringify(params).slice(0, 120)}]`);
    }
    await new Promise(r => setTimeout(r, PAUSA_MS));
  }
  console.log(`\n${ok}/${lista.length} OK`);
})();
