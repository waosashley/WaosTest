// Un objeto por comando de Stellarwa.
// param: nombre del parámetro de la API que recibe el texto del usuario.
// media: 'image' | 'audio' | 'video' → el comando toma el archivo respondido o enviado.
// avatar: parámetro que recibe la foto (imagen del chat o foto de perfil de la persona objetivo).
// avatares: [emisor, objetivo] → dos parámetros con las fotos de perfil.
// dosParams: [a, b] → el usuario escribe "a | b".
// paramUrl: parámetro alternativo cuando el texto es un enlace http(s).
// grupo: añade guildName y guildIcon con el nombre y la foto del grupo.
// mantenimiento: responde que está en mantenimiento sin llamar a la API.
// nsfw: solo funciona si la dueña activó !nsfw on.
const FONDO_PRUEBA = 'https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg';

module.exports = [
  // Acortadores
  { name: 'acortar', ruta: '/short/nexray', param: 'url' },
  { name: 'tinyurl', ruta: '/short/tinyurl', param: 'url' },

  // Descargas
  { name: 'deezer', ruta: '/dl/deezer', param: 'url' },
  { name: 'facebook', ruta: '/dl/facebook', param: 'url' },
  { name: 'instagram', ruta: '/dl/instagram', param: 'url', mantenimiento: true },
  { name: 'mfinfo', ruta: '/dl/mediafire', param: 'url' },
  { name: 'soundcloud', ruta: '/dl/soundcloud', param: 'url' },
  { name: 'spotify', ruta: '/dl/spotify', param: 'url' },
  { name: 'threads', ruta: '/dl/threads', param: 'url' },
  { name: 'tiktok', ruta: '/dl/tiktok', param: 'url' },
  { name: 'tiktokmp3', ruta: '/dl/tiktokmp3', param: 'url' },
  { name: 'tiktokv2', ruta: '/dl/tiktokv2', param: 'url' },
  { name: 'twitter', ruta: '/dl/twitter', param: 'url' },
  { name: 'ytmp3', ruta: '/dl/ytmp3', param: 'url', mantenimiento: true },
  { name: 'ytmp4', ruta: '/dl/ytmp4', param: 'url', mantenimiento: true },
  { name: 'ytplay', ruta: '/dl/youtubeplay', param: 'query', paramUrl: 'url' },

  // StickerLy
  { name: 'stickerly', ruta: '/stickerly/search', param: 'q' },
  { name: 'stickerlydetalle', ruta: '/stickerly/detail', param: 'url' },

  // Stalking
  { name: 'githubstalk', ruta: '/stalking/github', param: 'username' },
  { name: 'telegramstalk', ruta: '/stalking/telegram', param: 'channel' },

  // Búsquedas
  { name: 'buscarapk', ruta: '/search/apk', param: 'query' },
  { name: 'buscarcosplay', ruta: '/search/cosplaytele', param: 'query' },
  { name: 'buscardeezer', ruta: '/search/deezer', param: 'query' },
  { name: 'buscarfacebook', ruta: '/search/facebook', param: 'query' },
  { name: 'buscarimagen', ruta: '/search/googleimagen', param: 'query', mantenimiento: true },
  { name: 'buscarinstagram', ruta: '/search/instagram', param: 'query' },
  { name: 'buscarmediafire', ruta: '/search/mediafire', param: 'query', mantenimiento: true },
  { name: 'buscarpinterest', ruta: '/search/pinterest', param: 'query' },
  { name: 'buscarpinterestvideo', ruta: '/search/pinterestvideo', param: 'query' },
  { name: 'buscarsoundcloud', ruta: '/search/soundcloud', param: 'query' },
  { name: 'buscarspotify', ruta: '/search/spotify', param: 'query' },
  { name: 'buscartiktok', ruta: '/search/tiktok', param: 'query' },
  { name: 'buscarwallpaper', ruta: '/search/wallpapervideo', param: 'query' },
  { name: 'buscaryt', ruta: '/search/yt', param: 'query' },

  // Utilidades
  { name: 'brat', ruta: '/tools/brat', param: 'text' },
  { name: 'pais', ruta: '/tools/country', param: 'name' },
  { name: 'emojimix', ruta: '/tools/emojimix', param: 'q' },
  { name: 'hostinfo', ruta: '/tools/hostinfo', param: 'domain' },
  { name: 'ocr', ruta: '/tools/ocr', param: 'url', media: 'image' },
  { name: 'letra', ruta: '/tools/lyrics', param: 'query' },
  { name: 'npm', ruta: '/tools/npmjs', param: 'q' },
  { name: 'stickerquote', ruta: '/tools/quotesticker', param: 'text' },
  { name: 'removebg', ruta: '/tools/removebg', param: 'url', media: 'image' },
  { name: 'ssweb', ruta: '/tools/ssweb', param: 'url' },
  { name: 'traducir', ruta: '/tools/translate', param: 'text' },
  { name: 'vocalremover', ruta: '/tools/vocalremover', param: 'url', media: 'audio' },
  { name: 'newsletter', ruta: '/tools/newsletter', param: 'url' },

  // Anime
  { name: 'animedl', ruta: '/anime/dl/anime', param: 'query' },
  { name: 'episodio', ruta: '/anime/dl/episode', dosParams: ['query', 'ep'] },
  { name: 'bluearchive', ruta: '/anime/bluearchive' },
  { name: 'interaccion', ruta: '/sfw/interaction', param: 'type' },
  { name: 'animewaifu', ruta: '/anime/waifu' },

  // Generadores de imágenes
  { name: 'borraimg', ruta: '/generate/delete', param: 'url', media: 'image' },
  { name: 'hornyimg', ruta: '/generate/horny', avatar: 'avatar' },
  { name: 'levelup', ruta: '/generate/levelup', avatar: 'avatar' },
  { name: 'levelup2', ruta: '/generate/levelup2', param: 'username', avatar: 'avatar' },
  { name: 'perfildiscord', ruta: '/generate/profilediscord', param: 'username', avatar: 'avatar' },
  { name: 'rankcard', ruta: '/generate/rank', param: 'username', avatar: 'avatar', extra: { background: FONDO_PRUEBA, level: '1', currxp: '50', needxp: '100' } },
  { name: 'rankcard2', ruta: '/generate/rank2', param: 'username', avatar: 'avatar' },
  { name: 'seguridad', ruta: '/generate/security', param: 'username', avatar: 'avatar' },
  { name: 'ship', ruta: '/generate/ship', avatares: ['avatar1', 'avatar2'] },
  { name: 'tweet', ruta: '/generate/tweet', param: 'username', avatar: 'avatar' },
  { name: 'bienvenida2', ruta: '/generate/welcome2', param: 'username', avatar: 'avatar' },
  { name: 'bienvenidaimg', ruta: '/generate/welcome-image', param: 'username', avatar: 'avatar', grupo: true, extra: { background: FONDO_PRUEBA, memberCount: '10' } },
  { name: 'despedidaimg', ruta: '/generate/bye-image', param: 'username', avatar: 'avatar' },
  { name: 'tarjetainsta', ruta: '/generate/instagram', param: 'username', avatares: ['avatar', 'postImage'], extra: { likeCount: '1000', likeText: 'Me gusta' } },

  // IA
  { name: 'chatgpt', ruta: '/ai/chatgpt', param: 'text' },
  { name: 'gptprompt', ruta: '/ai/gptprompt', param: 'text' },
  { name: 'gemini', ruta: '/ai/gemini', param: 'text' },

  // NSFW (apagado por defecto; !nsfw on lo activa)
  { name: 'xnxxbuscar', ruta: '/nsfw/search/xnxx', param: 'query', nsfw: true },
  { name: 'xvideosbuscar', ruta: '/nsfw/search/xvideos', param: 'query', nsfw: true },
  { name: 'danbooru', ruta: '/nsfw/danbooru', param: 'keyword', nsfw: true },
  { name: 'gelbooru', ruta: '/nsfw/gelbooru', param: 'keyword', nsfw: true },
  { name: 'rule34', ruta: '/nsfw/rule34', param: 'query', nsfw: true },
  { name: 'safebooru', ruta: '/nsfw/safebooru', param: 'query', nsfw: true },
  { name: 'pornhubdl', ruta: '/nsfw/dl/pornhub', param: 'url', nsfw: true },
  { name: 'xnxxdl', ruta: '/nsfw/dl/xnxx', param: 'url', nsfw: true },
  { name: 'xvideosdl', ruta: '/nsfw/dl/xvideos', param: 'url', nsfw: true },
  { name: 'nsfwdetect', ruta: '/nsfw/detect', param: 'url', media: 'image', nsfw: true },
  { name: 'nsfwinteraccion', ruta: '/nsfw/interaction', param: 'type', nsfw: true },
  { name: 'nsfwimagen', ruta: '/nsfw/image', param: 'category', nsfw: true },
  { name: 'nsfwwaifu', ruta: '/nsfw/waifu', nsfw: true },
];
