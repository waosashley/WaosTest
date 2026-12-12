const BOT_TITLE = '✨ ASHPPIE_BOT_V1.3 ✨';
const U = require('../lib/utils');

// Comandos ocultos: solo se muestran con !menu founder a la dueña principal. No están en CATEGORIES.
const FOUNDER = [
  ['!download list / get / delete <número>', 'Gestiona las descargas guardadas'],
  ['!mediafire <enlace>', 'Descarga un enlace de mediafire.com y lo guarda en !download'],
  ['!update', 'Descarga los cambios de GitHub, instala dependencias y reinicia el bot'],
  ['!sh <comando>', 'Ejecuta un comando en el servidor (también por privado)'],
  ['!setprefix <símbolo>', 'Cambia el prefijo de los comandos (ej. !setprefix #)'],
  ['.addowner @usuario', 'Da permisos de owner'],
  ['.delowner @usuario', 'Quita permisos de owner'],
  ['!addownertemp @usuario <tiempo>', 'Owner temporal (ej. 60s, 1h, 1d)'],
  ['!nsfw on / off', 'Activa o desactiva los comandos NSFW de Stellarwa (xnxxbuscar, rule34, nsfwdetect…)'],
];

// key: argumento de !menu <key>; items: [comando, descripción corta]
const CATEGORIES = [
  { key: 'moderacion', title: '🛡️ Moderación', items: [
    ['!kick', 'Saca a alguien del grupo (@usuario)'],
    ['!warn', 'Advertencia; a la tercera se va (@usuario)'],
    ['!mute', 'Cierra el grupo, o silencia a @usuario'],
    ['!unmute', 'Abre el grupo, o desilencia a @usuario'],
    ['!mutelist', 'Lista de silenciados'],
    ['!delmsg', 'Borra los mensajes recientes de @usuario (opcional: 1h, 30m…)'],
    ['!mutec', 'Silencia a @usuario en toda la comunidad'],
    ['!unmutec', 'Quita el silencio de comunidad a @usuario'],
  ] },
  { key: 'filtros', title: '🚫 Filtros', items: [
    ['!banword', 'Prohíbe palabras a @usuario'],
    ['!unbanword', 'Quita las prohibiciones de @usuario'],
    ['!banwordgroup', 'Prohíbe una palabra en todo el grupo'],
    ['!unbanwordgroup', 'Quita una palabra prohibida del grupo'],
    ['!listbanwords', 'Lista las palabras prohibidas'],
  ] },
  { key: 'stickers', title: '🎭 Stickers', items: [
    ['!bansticker', 'Prohíbe un sticker (admins en su grupo; owners en su grupo con "group", o en todos con "community"/"com"; responde al sticker; añade nowarn para no dar #warn)'],
    ['!unbansticker', 'Quita la prohibición (solo dueña; responde al sticker)'],
    ['!banimagen', 'Prohíbe una imagen (responde a la imagen; dueña en todos los grupos, admins en el suyo; nowarn = sin #warn)'],
    ['!unbanimagen', 'Quita la prohibición de una imagen (responde a la imagen)'],
    ['!bannedimages', 'Te envía en privado las imágenes baneadas del grupo (admins)'],
    ['!stickerwarns', 'Activa/desactiva los #warn por stickers baneados en el grupo (on/off, admins)'],
    ['!bannedstickers', 'Te envía en privado los stickers baneados (admins: este grupo; "community"/"com" = owners, baneos globales)'],
    ['!addcmd', 'Registra un sticker como comando: !addcmd !comando'],
    ['!delcmd', 'Elimina un sticker-comando (responde al sticker)'],
    ['!listcmd', 'Lista los sticker-comandos'],
    ['!tomp3', 'Extrae el audio de un sticker con sonido y lo envía como MP3 (responde al sticker)'],
    ['!sa', 'Sticker con sonido (audio + foto/video/sticker)'],
    ['!sav', 'Sticker con el audio de un video'],
  ] },
  { key: 'audio', title: '🎵 Audio', items: [
    ['!playaudio', 'Descarga audio: !playaudio <canción o link>'],
    ['!mp4', 'Descarga video: !mp4 <nombre o link>'],
    ['!fast <factor>', 'Acelera un audio o vídeo respondido: !fast 1.25x (de 1 a 10)'],
    ['!slow <factor>', 'Ralentiza un audio o vídeo respondido: !slow 1.5x (de 1 a 10)'],
    ['!modvoice', 'Cambia el tono de un audio: aguda/grave 1-12'],
    ['!cutaudio', 'Corta un audio: !cutaudio 00:25 01:20 (o !ca / !cut 00:25 para quitar solo el inicio)'],
    ['!cutv', 'Corta un vídeo: !cutv 00:25 01:20 (o !cutv 00:25 para quitar solo el inicio)'],
    ['!loquendo', 'Texto a nota de voz con voz neural en español (!loquendo <texto>)'],
  ] },
  { key: 'juegos', title: '🎮 Juegos', items: [
    ['!buscaminas', 'facil / medio / dificil / multi (A1 e · A1 b)'],
    ['!triviamath', 'Trivia (rank / stop) · alias !tm'],
    ['!ruletarusa', 'create / unirme / iniciar / stop (bang en tu turno)'],
    ['!ruletafake', 'Ruleta sin expulsar'],
    ['!conecta4', 'unirme / iniciar / stop (6x7, 2 jugadores)'],
    ['!ajedrez', 'unirme / iniciar / stop (mueve con E2 E4)'],
    ['!battleship', 'unirme / iniciar / stop (barcos por privado, disparos con D5)'],
    ['!palabra', 'Palabra revuelta: ordena las letras y responde al mensaje. !palabra rank / stop'],
    ['!ahorcado', 'Ahorcado: el grupo propone letras o la palabra completa. !ahorcado rank / stop'],
    ['!akinator', 'el genio adivina tu personaje (responde sí/no)'],
    ['!buckshot', 'Buckshot Roulette con objetos: !buckshot [reales fogueo] (ej. !buckshot 1 9)'],
    ['!buckinfo', 'Explica un artilugio de Buckshot (ej. !buckinfo lupa)'],
  ] },
  { key: 'maker', title: '🎨 Maker', items: [
    ['!blur', 'Difumina la foto de perfil (@usuario o tú)'],
    ['!hornycard', 'Tarjeta "horny" con la foto de perfil'],
    ['!itssostupid', 'Meme "it\'s so stupid" con texto (!itssostupid texto)'],
    ['!simpcard', 'Tarjeta "simp" con la foto de perfil'],
    ['!lolice', 'Foto de perfil con la alerta "¡Llamen a la policía!"'],
    ['!pixel', 'Pixela tu foto de perfil (!pixel comentario)'],
    ['!ytcomment', 'Comentario falso de YouTube (!ytcomment texto)'],
    ['!txt', 'Escribe texto en un cristal empañado (!txt texto o responde a un mensaje)'],
    ['!qc', 'Convierte un mensaje citado en sticker tipo chat (con foto de perfil); si citas un audio, sticker animado con sonido'],
  ] },
  { key: 'grupo', title: '👥 Grupo (admins)', items: [
    ['!tagall', 'Menciona a todos (con texto opcional)'],
    ['!hidetag', 'Menciona a todos sin mostrar la lista'],
    ['!promote', 'Hace admin a @usuario'],
    ['!demote', 'Quita admin a @usuario (no owners ni VIP)'],
    ['!infogrupo', 'Información del grupo'],
    ['!bienvenida', 'on / off / texto <mensaje> / ver (usa {user} y {grupo})'],
    ['!despedida', 'on / off / texto <mensaje> / ver (usa {user} y {grupo})'],
    ['!autorespuesta', 'palabra | respuesta · del <palabra> · list (admins)'],
  ] },
  { key: 'economia', title: '💰 Economía', items: [
    ['!economy', 'on / off: activa la economía en el grupo (admins; apagada por defecto)'],
    ['!bal', 'Ver tus monedas (alias !saldo)'],
    ['!diario', 'Cobra 500 monedas cada 24 h (alias !daily)'],
    ['!trabajar', 'Gana monedas cada 30 min (alias !work)'],
    ['!baltop', 'Top de monedas del grupo (alias !ranking)'],
    ['!dep', 'Mete monedas en el banco: !dep <cantidad> o !dep all (alias !d)'],
    ['!retirar', 'Saca monedas del banco: !retirar <cantidad> o all (alias !ret)'],
    ['!rob', 'Roba monedas de la cartera de @usuario, cada 1 h (alias !robar)'],
  ] },
  { key: 'gacha', title: '🎴 Gacha', items: [
    ['!rw', 'Gira la ruleta y sale una waifu de AniList (alias !rollwaifu), cada 5 min'],
    ['!rg', 'Gira la ruleta y sale un videojuego de RAWG para coleccionar (alias !rollgame), cada 5 min'],
    ['!c', 'Responde al !rw o !rg para reclamar el resultado (alias !claim). Waifus y juegos tienen cooldown de 5 min cada uno'],
    ['!vote <nombre>', 'Sube el valor de una waifu entre 35 y 50 puntos, cada 3 h'],
    ['!ginfo', 'Muestra si ya puedes girar, votar o reclamar, y cuánto falta si no'],
    ['!harem', 'Lista tus waifus y su valor total'],
    ['!col [@usuario]', 'Muestra tu colección de waifus y juegos (o la de @usuario) con su valor total (alias !colección)'],
    ['!givechar <nombre> @usuario', 'Regala una waifu de tu harem a otro usuario'],
    ['!givegame <nombre> @usuario', 'Regala un juego de tu colección a otro usuario'],
    ['!gacha list', 'Muestra las waifus del gacha en este grupo con su valor'],
    ['!ainfo <fuente>', 'Lista los personajes de una misma obra del grupo, del mayor valor al menor'],
    ['!winfo <nombre>', 'Vista previa de una waifu, sin posibilidad de reclamarla'],
    ['!wimage <nombre>', 'Busca en AniList el personaje con nombre más parecido y muestra su vista previa'],
    ['!gacha del <nombre>', 'Owner: borra un personaje personalizado del gacha en todos los grupos'],
    ['!gacha edit <nombre> <campo> <valor>', 'Owner: cambia nombre, fuente, valor, genero o probabilidad (1/N) de un personalizado'],
    ['!gacha ajustar', 'Owner: pasa a 1/500 los personajes personalizados con probabilidad menor a 1/150'],
    ['!gacha reset', 'Owner principal: reinicia el progreso del gacha en este grupo (dueños, valores, cooldowns)'],
    ['!gacha restore', 'Owner principal: deshace el último !gacha reset del grupo'],
    ['!gacha probs', 'Muestra el nombre y la probabilidad (1/N) de cada personaje personalizado'],
    ['!gacha on/off', 'Admins: activa o apaga el gacha en este grupo (apagado por defecto)'],
  ] },
  { key: 'diversion', title: '🎉 Diversión', items: [
    ['!puertas [meta]', 'Juego de 2 jugadores: gana quien llega antes a la meta de vidas (1-50, por defecto 10). Owners y VIP gestionan las situaciones'],
    ['!dado', 'Tira un dado (!dado [caras])'],
    ['!moneda', 'Cara o cruz'],
    ['!8ball', 'Bola mágica: !8ball <pregunta>'],
    ['!reverso', 'Escribe el texto al revés'],
    ['!mayus', 'Texto en mayúsculas'],
    ['!ascii', 'Texto en arte ASCII (máx. 40 caracteres)'],
    ['!qr', 'Genera un código QR de un texto o enlace'],
    ['!recordar', 'Recordatorio: !recordar 10m <texto> (máx. 7d)'],
  ] },
  { key: 'utilidades', title: '⚙️ Utilidades', items: [
    ['!download', 'Descarga de Facebook, TikTok, X/Twitter o Instagram y la envía (alias !tt !fb !ig !x). Cualquiera puede usarlo y no se guarda; la dueña puede usar !download save <enlace> para guardarlo'],
    ['!blockcmd', 'Bloquea un comando en el grupo (solo creadora)'],
    ['!unblockcmd', 'Desbloquea un comando en el grupo'],
    ['!blockcmdlist', 'Lista los comandos bloqueados'],
    ['!listowners', 'Lista los owners del bot (solo creadora)'],
    ['!programar', 'Programa apertura/cierre del grupo'],
    ['!delprogramar', 'Elimina una programación'],
    ['!cooldown', 'Quita el cooldown de buscaminas (solo creadora)'],
    ['!ping', 'Comprueba si el bot responde'],
    ['!menu', 'Este menú'],
  ] },
  { key: 'ia', title: '🧠 IA y HD', items: [
    ['!hd', 'Mejora una imagen (responde a una imagen o envíala con !hd)'],
    ['!imagen', 'Busca una imagen (!imagen texto)'],
    ['!chatgpt', 'Pregunta a ChatGPT (!chatgpt texto)'],
    ['!gptprompt', 'ChatGPT con instrucciones (!gptprompt texto)'],
    ['!gemini', 'Pregunta a Gemini (!gemini texto)'],
    ['!remini', 'Mejora la resolución de una imagen (responde a una imagen)'],
    ['!ocr', 'Extrae el texto de una imagen (responde a una imagen)'],
    ['!removebg', 'Quita el fondo de una imagen (responde a una imagen)'],
  ] },
  { key: 'descargas_api', title: '⬇️ Descargas', items: [
    ['!tiktok', 'Descarga un video de TikTok (!tiktok enlace)'],
    ['!tiktokmp3', 'Descarga el audio de un TikTok (!tiktokmp3 enlace)'],
    ['!tiktokv2', 'TikTok, otra fuente (!tiktokv2 enlace)'],
    ['!twitter', 'Descarga video o imágenes de Twitter/X (!twitter enlace)'],
    ['!facebook', 'Descarga de Facebook (!facebook enlace)'],
    ['!threads', 'Descarga de Threads (!threads enlace)'],
    ['!spotify', 'Descarga una canción de Spotify (!spotify enlace)'],
    ['!soundcloud', 'Descarga audio de SoundCloud (!soundcloud enlace)'],
    ['!deezer', 'Descarga una canción de Deezer (!deezer enlace)'],
    ['!ytplay', 'Busca y descarga de YouTube (!ytplay nombre o enlace)'],
    ['!mfinfo', 'Información de un archivo de MediaFire (!mfinfo enlace)'],
    ['!instagram', 'Descarga de Instagram (en mantenimiento)'],
    ['!ytmp3', 'YouTube a MP3 (en mantenimiento)'],
    ['!ytmp4', 'YouTube a MP4 (en mantenimiento)'],
  ] },
  { key: 'busquedas_api', title: '🔎 Búsquedas', items: [
    ['!buscaryt', 'Busca videos en YouTube (!buscaryt texto)'],
    ['!buscarspotify', 'Busca canciones en Spotify (!buscarspotify texto)'],
    ['!buscardeezer', 'Busca canciones en Deezer (!buscardeezer texto)'],
    ['!buscarsoundcloud', 'Busca música en SoundCloud (!buscarsoundcloud texto)'],
    ['!buscartiktok', 'Busca videos en TikTok (!buscartiktok texto)'],
    ['!buscarinstagram', 'Busca publicaciones en Instagram (!buscarinstagram texto)'],
    ['!buscarfacebook', 'Busca publicaciones en Facebook (!buscarfacebook texto)'],
    ['!buscarpinterest', 'Busca imágenes en Pinterest (!buscarpinterest texto)'],
    ['!buscarpinterestvideo', 'Busca videos en Pinterest (!buscarpinterestvideo texto)'],
    ['!buscarwallpaper', 'Busca live wallpapers (!buscarwallpaper texto)'],
    ['!buscarcosplay', 'Busca en CosplayTele (!buscarcosplay texto)'],
    ['!buscarapk', 'Busca archivos APK (!buscarapk nombre)'],
    ['!buscarimagen', 'Busca imágenes en Google (en mantenimiento)'],
    ['!buscarmediafire', 'Busca archivos en MediaFire (en mantenimiento)'],
    ['!stickerly', 'Busca paquetes de stickers (!stickerly texto)'],
    ['!stickerlydetalle', 'Detalle de un paquete de stickers (!stickerlydetalle enlace)'],
  ] },
  { key: 'utilidades_api', title: '🧰 Utilidades API', items: [
    ['!acortar', 'Acorta un enlace con Nexray (!acortar enlace)'],
    ['!tinyurl', 'Acorta un enlace con TinyURL (!tinyurl enlace)'],
    ['!brat', 'Texto estilo Brat (!brat texto)'],
    ['!stickerquote', 'Sticker de cita estilo Telegram (!stickerquote texto)'],
    ['!letra', 'Letra de una canción (!letra canción)'],
    ['!traducir', 'Traduce un texto (!traducir texto)'],
    ['!pais', 'Información de un país (!pais nombre)'],
    ['!npm', 'Busca un paquete de npm (!npm nombre)'],
    ['!hostinfo', 'Información de un dominio (!hostinfo dominio)'],
    ['!ssweb', 'Captura de una página web (!ssweb enlace)'],
    ['!emojimix', 'Combina dos emojis (!emojimix 😂+🥰)'],
    ['!vocalremover', 'Separa la voz del instrumental (responde a un audio)'],
    ['!newsletter', 'Información de un canal de WhatsApp (!newsletter enlace)'],
  ] },
  { key: 'anime_api', title: '🌸 Anime y generadores', items: [
    ['!animedl', 'Busca anime para descargar (!animedl nombre)'],
    ['!episodio', 'Enlace de un episodio (!episodio anime | número)'],
    ['!bluearchive', 'Imagen aleatoria de Blue Archive'],
    ['!animewaifu', 'Waifu aleatoria'],
    ['!interaccion', 'Interacción anime (!interaccion hug)'],
    ['!borraimg', 'Genera una imagen de "eliminado" (responde a una imagen)'],
    ['!hornyimg', 'Tarjeta horny con tu foto de perfil'],
    ['!levelup', 'Imagen de subida de nivel'],
    ['!levelup2', 'Tarjeta de subida de nivel (V2)'],
    ['!perfildiscord', 'Tarjeta de perfil de Discord'],
    ['!rankcard', 'Tarjeta de rango'],
    ['!rankcard2', 'Tarjeta de rango (V2)'],
    ['!seguridad', 'Tarjeta de seguridad'],
    ['!ship', 'Tarjeta de ship con tu foto y la de la persona etiquetada'],
    ['!tweet', 'Tarjeta estilo tweet'],
    ['!bienvenida2', 'Imagen de bienvenida alternativa'],
    ['!bienvenidaimg', 'Imagen de bienvenida'],
    ['!despedidaimg', 'Imagen de despedida'],
    ['!tarjetainsta', 'Tarjeta estilo Instagram'],
  ] },
];

const findCategory = key => CATEGORIES.find(c => c.key === key);

const PARAMS_TEXT = `*Comandos con parámetros*

!kick @usuario — saca a alguien
!warn @usuario — advertencia (3 y se va)
!mute @usuario — silencia a alguien
!unmute @usuario — desilencia
!delmsg @usuario [tiempo] — borra sus mensajes (ej. !delmsg @usuario 1h)
!mutec @usuario [tiempo] — silencia en toda la comunidad
!unmutec @usuario — quita el silencio de comunidad
!banword @usuario palabras — prohíbe palabras
!unbanword @usuario — quita prohibiciones
!bansticker (responder sticker) — prohíbe sticker (owners: "group" = este grupo; "community"/"com" = todos los grupos; "nowarn" = sin #warn)
!unbansticker (responder sticker) — lo quita (solo dueña)
!stickerwarns on|off — activa/desactiva los #warn por stickers baneados en el grupo
!addcmd !comando (responder sticker) — registra sticker
!delcmd (responder sticker) — elimina comando
A1 e — excava la casilla A1 (durante una partida)
A1 b — pone o quita bandera (durante una partida)
A1e B2e C3b — varias jugadas en un mensaje
!buscaminas multi facil — multijugador por turnos (2 a 4)
!cooldown @usuario off — quita cooldown de buscaminas (solo creadora)
!ytcomment texto — comentario falso de YouTube
!txt texto — escribe texto en la imagen (o responde a un mensaje)`;

const mainBody = () =>
  '📋 *Lista de comandos*\n\n' +
  CATEGORIES.map(c => `${c.title} → !menu ${c.key}`).join('\n') + '\n\n' +
  'Toca el botón para verlos por categoría 👇\n' +
  `Prefijo: ${U.getPrefix()}`;

const categoryBody = c =>
  `*${c.title}*\n\n` + c.items.map(([cmd, d]) => `*${cmd}*\n${d}`).join('\n\n');

// Baileys 7.0.0-rc14: sendMessage no soporta listMessage/interactiveMessage,
// así que se envía con relayMessage + nodo biz (single_select nativo).
async function sendMenu({ sock, groupJid, body, buttonTitle, sections }) {
  const secciones = sections.map(s => ({
    ...s,
    rows: s.rows.map(r => ({ ...r, title: U.aPrefijo(r.title), description: U.aPrefijo(r.description), id: U.aPrefijo(r.id) })),
  }));
  const buttonParamsJson = JSON.stringify({ title: buttonTitle, sections: secciones });
  await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: BOT_TITLE, hasMediaAttachment: false },
      body: { text: U.aPrefijo(body) },
      nativeFlowMessage: { buttons: [{ name: 'single_select', buttonParamsJson }] },
    },
  }, {
    additionalNodes: [{
      tag: 'biz',
      attrs: {},
      content: [{
        tag: 'interactive',
        attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }],
    }],
  });
}

module.exports = {
  name: 'menu',
  aliases: ['help', 'comandos'],
  public: true,
  run: async ({ args, reply, sock, groupJid, senderJid, senderPn }) => {
    const arg = (args[0] || '').toLowerCase();

    if (arg === 'params') return reply({ text: U.aPrefijo(PARAMS_TEXT) });

    // Si no es la dueña, cae al menú normal sin revelar que existe
    if (arg === 'founder' && U.esPrincipalReal(senderJid, senderPn)) {
      return reply({ text: U.aPrefijo(`🔐 *Comandos de la dueña*\n\n` + FOUNDER.map(([cmd, d]) => `*${cmd}*\n${d}`).join('\n\n')) });
    }

    const category = findCategory(arg);
    if (category) {
      const rows = category.items.map(([cmd, d]) => ({ title: cmd, description: d, id: cmd }));
      rows.push({ title: '🔙 Volver', description: 'Volver a las categorías', id: '!menu' });
      return sendMenu({
        sock, groupJid,
        body: categoryBody(category),
        buttonTitle: '📋 Elegir comando',
        sections: [{ title: category.title, rows }],
      });
    }

    const rows = CATEGORIES.map(c => ({ title: c.title, description: `${c.items.length} comandos`, id: `!menu ${c.key}` }));
    rows.push({ title: '⌨️ Con parámetros', description: 'Comandos que llevan @usuario u otros datos', id: '!menu params' });
    return sendMenu({
      sock, groupJid,
      body: mainBody(),
      buttonTitle: '📖 Ver categorías',
      sections: [{ title: 'Categorías', rows }],
    });
  },
};
