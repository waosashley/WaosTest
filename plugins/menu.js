const U = require('../lib/utils');
const INTERACCIONES = require('../lib/interacciones');

// Comandos ocultos: solo se muestran con !menu founder a la dueña principal. No están en CATEGORIES.
const FOUNDER = [
  ['!download list / get / delete <número>', 'Gestiona las descargas guardadas'],
  ['!mediafire <enlace>', 'Descarga un enlace de mediafire.com y lo guarda en !download'],
  ['!update', 'Descarga los cambios de GitHub, instala dependencias y reinicia el bot'],
  ['!sh <comando>', 'Ejecuta un comando en el servidor (también por privado)'],
  ['!setprefix <símbolo>', 'Cambia el prefijo de los comandos (ej. !setprefix #)'],
  ['!setbotname <nombre>', 'Cambia el nombre del bot que sale en el menú (alias !name)'],
  ['!addvip @usuario', 'Da permisos de owner (VIP)'],
  ['!sub add @usuario', 'Deja a alguien usar los comandos del subbot (global, sin privilegios de dueña)'],
  ['!sub del @usuario', 'Quita el acceso de alguien a los comandos del subbot'],
  ['!sub list', 'Muestra quién puede usar los comandos del subbot'],
  ['!delvip @usuario', 'Quita permisos de owner (VIP)'],
  ['!addviptemp @usuario <tiempo>', 'Owner temporal (VIP temporal) (ej. 60s, 1h, 1d)'],
  ['!instrumental', 'Separa la voz y devuelve el instrumental (responde a un audio). Solo dueña'],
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
    ['!banbot @usuario [tiempo] | list | unban @usuario', 'Ignora los comandos de @usuario en el bot (este grupo; admins)'],
    ['!banbotc @usuario [tiempo] | list | unban @usuario', 'Ignora los comandos de @usuario en el bot en toda la comunidad (solo owners)'],
    ['!nsfwdetector on|off (alias !nd)', 'Borra fotos, documentos de imagen, stickers, GIFs y vídeos +18 y los reenvía a las alertas (admins; apagado por defecto)'],
    ['!nd check', 'Responde a un archivo para ver si es +18 según la API y si está en las excepciones (admins)'],
    ['!nd exeption add', 'Responde a un archivo para que el detector +18 no lo borre en ningún grupo (staff del bot)'],
    ['!nd exeption del', 'Responde a un archivo o usa !nd exeption del <número> para quitar la excepción (staff del bot)'],
    ['!nd exeption list', 'Muestra las excepciones +18 globales (staff del bot)'],
  ] },
  { key: 'filtros', title: '🚫 Filtros', items: [
    ['!banword', 'Prohíbe palabras a @usuario'],
    ['!unbanword', 'Quita las prohibiciones de @usuario'],
    ['!banwordgroup', 'Prohíbe una palabra en todo el grupo'],
    ['!unbanwordgroup', 'Quita una palabra prohibida del grupo'],
    ['!listbanwords', 'Lista las palabras prohibidas'],
    ['!check', 'Responde a un mensaje para ver por qué está baneado'],
  ] },
  { key: 'stickers', title: '🎭 Stickers', items: [
    ['!bansticker', 'Prohíbe un sticker (admins en su grupo; owners: sin ámbito/"grupo", "comunidad" o "global"; responde al sticker; nowarn para no dar #warn)'],
    ['!unbansticker', 'Quita la prohibición (solo dueña; responde al sticker)'],
    ['!banaudio', 'Prohíbe el audio de un sticker o un audio (responde a él; no borra la imagen; owners: "global"/"com" = todos los grupos)'],
    ['!unbanaudio', 'Quita la prohibición de un audio (responde al sticker o al audio)'],
    ['!banimagen', 'Prohíbe una imagen (responde a la imagen; dueña en todos los grupos, admins en el suyo; nowarn = sin #warn)'],
    ['!unbanimagen', 'Quita la prohibición de una imagen (responde a la imagen)'],
    ['!bannedimages', 'Te envía en privado las imágenes baneadas del grupo (admins)'],
    ['!stickerwarns', 'Activa/desactiva los #warn por stickers baneados en el grupo (on/off, admins)'],
    ['!bannedstickers', 'Muestra un menú para ver los stickers baneados: este grupo, comunidad o global (owners)'],
    ['!addcmd', 'Registra un sticker como comando: !addcmd !comando'],
    ['!delcmd', 'Elimina un sticker-comando (responde al sticker)'],
    ['!listcmd', 'Lista los sticker-comandos'],
    ['!tomp3', 'Extrae el audio de un sticker con sonido y lo envía como MP3 (responde al sticker)'],
    ['!tovideo', 'Convierte un sticker en vídeo MP4; si tiene sonido, lo incluye completo (responde al sticker)'],
    ['!tomp4', 'Igual que !tovideo: envía el sticker como vídeo MP4 y con su audio si lo tiene (responde al sticker)'],
    ['!s', 'Convierte una imagen, vídeo/GIF (máx. 10 s) o sticker en sticker (responde al archivo)'],
    ['!sa', 'Sticker con sonido (audio + foto/video/sticker)'],
    ['!sav', 'Sticker con el audio de un video'],
  ] },
  { key: 'stickerscustom', title: '🖼️ Stickers Custom', items: [
    ['!saori <texto>', 'Texto dentro del globo de Saori; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!ashppie <texto>', 'Texto dentro del globo de Ashppie; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!cloe <texto>', 'Texto dentro del globo de Cloe; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!kenia <texto>', 'Texto dentro del globo de Kenia; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!mkenia <texto>', 'Texto dentro del globo de Mkenia; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!punky <texto>', 'Texto dentro del globo de Punky; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!veronica <texto>', 'Texto dentro del globo de Verónica; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!stickercustom add waos', 'Guarda tu personaje en la plantilla oficial como comando !s<nombre> (responde a la imagen; máx. 10 letras; dueña y owners: sin la s)'],
    ['!stickercustom check', 'Responde a una imagen para ver el área donde iría el texto del sticker custom'],
    ['!stickercustom plantilla', 'Envía la plantilla oficial para dibujar tu personaje'],
    ['!scustom @usuario texto', 'Sticker en caliente con la foto de perfil y el nombre del usuario (no se guarda; responde a un medio si quieres)'],
    ['!stickercustom list', 'Lista los stickers custom'],
    ['!stickercustom del <número>', 'Borra un sticker custom (número de !stickercustom list)'],
  ] },
  { key: 'audio', title: '🎵 Audio', items: [
    ['!fast <factor>', 'Acelera un audio o vídeo respondido: !fast 1.25x (de 1 a 10)'],
    ['!slow <factor>', 'Ralentiza un audio o vídeo respondido: !slow 1.5x (de 1 a 10)'],
    ['!modvoice', 'Cambia el tono de un audio: aguda/grave 1-12'],
    ['!cutaudio', 'Corta un audio: !cutaudio 00:25 01:20 (o !ca / !cut 00:25 para quitar solo el inicio)'],
    ['!cutv', 'Corta un vídeo: !cutv 00:25 01:20 (o !cutv 00:25 para quitar solo el inicio)'],
    ['!scutv', 'Igual que !cutv, pero devuelve el recorte como sticker (máximo 8 segundos)'],
    ['!loquendo', 'Texto a nota de voz con voz neural en español (!loquendo <texto>)'],
    ['!replace', 'Reemplaza el audio de un vídeo: responde a un vídeo con !replace y luego a un audio (o al revés)'],
    ['!videoeditor', 'Editor de vídeo por pasos: responde a un vídeo con !videoeditor; usa recortar, velocidad, volumen, insertar, addaudio, mezclar, saturar, ia (lenguaje natural) y luego aplicar'],
  ] },
  { key: 'multimedia', title: '📥 Multimedia y descargas', items: [
    ['!download', 'Descarga de Facebook, TikTok, X/Twitter o Instagram y la envía (alias !tt !fb !ig !x). Cualquiera puede usarlo y no se guarda; la dueña puede usar !download save <enlace> para guardarlo'],
    ['!ttmp3', 'Descarga el audio de un video de TikTok en MP3: !ttmp3 <enlace>'],
    ['!mp4', 'Descarga video: !mp4 <nombre o link>'],
    ['!ytmp4', 'Descarga video de YouTube: !ytmp4 <nombre o enlace>'],
    ['!ytmp3', 'Descarga audio de YouTube: !ytmp3 <nombre o enlace> (alias !playaudio, !ytplay)'],
    ['!pinvideo', 'Video aleatorio de Pinterest para una búsqueda: !pinvideo <texto>'],
    ['!imagen', 'Busca una imagen (!imagen texto)'],
    ['!buscarsticker', 'Busca packs de stickers por nombre: !buscarsticker <texto>'],
    ['!packsticker', 'Envía los stickers de un pack encontrado con !buscarsticker'],
    ['!repack', 'Reempaca un pack citado con otro nombre y autor: !repack <descripción> | <Autor>'],
    ['!apk', 'Busca una app y envía su APK: !apk <nombre>'],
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
    ['!qc', 'Convierte un mensaje citado en sticker tipo chat (con foto de perfil); si citas un audio, sticker animado con sonido. Dueña: !qc +número "alias" mensaje (o responder a audio) para cualquier número'],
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
    ['!economy on/off', 'Activa la economía en el grupo (admins; apagada por defecto)'],
    ['!bal', 'Cartera y banco (alias !balance, !wallet)'],
    ['!dep <cantidad|all>', 'Mete dinero de la cartera al banco (alias !deposit)'],
    ['!with <cantidad|all>', 'Saca dinero del banco a la cartera (alias !withdraw)'],
    ['!pay @usuario <cantidad>', 'Envía dinero a otro miembro (alias !transfer)'],
    ['!lb', 'Ranking de cartera + banco (alias !top)'],
    ['!work', 'Trabajo con cooldown de 1 min (alias !trabajar)'],
    ['!daily', 'Recompensa cada 24 h con bono por racha (alias !diario)'],
    ['!weekly', 'Recompensa semanal (alias !semanal)'],
    ['!monthly', 'Recompensa mensual (alias !mensual)'],
    ['!crime', 'Golpe de alto riesgo: puede salir bien o mal, cada 5 min'],
    ['!slut', 'Encargo arriesgado: más pago, más pérdida, cada 10 min'],
    ['!beg', 'Pide limosna: poca recompensa, cada 2 min'],
    ['!rob @usuario', 'Roba de la cartera de otro (alias !steal), cada 1 h'],
    ['!shop', 'Tienda de artículos (alias !tienda)'],
    ['!buy <id|nombre> [cantidad]', 'Compra un artículo de la tienda'],
    ['!inv', 'Tu inventario (alias !inventory, !bag)'],
    ['!use <artículo>', 'Activa o usa un objeto (ej: !use escudo)'],
    ['!cf cara|cruz <cantidad>', 'Cara o cruz apostando (alias !coinflip)'],
    ['!slots <cantidad>', 'Tragamonedas con multiplicadores (alias !tragamonedas)'],
    ['!dice <cantidad>', 'Tira un dado contra el bot (alias !dado)'],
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
    ['!blockcmd', 'Bloquea un comando en el grupo (solo creadora)'],
    ['!unblockcmd', 'Desbloquea un comando en el grupo'],
    ['!blockcmdlist', 'Lista los comandos bloqueados'],
    ['!setmod', 'Define el bot de moderación que lee !warnlimit (solo creadora; off = quitar)'],
    ['!warnlimit', 'Expulsa al llegar a N advertencias del bot de moderación (número | off; solo creadora)'],
    ['!record', 'Graba los mensajes del grupo y envía un .txt al parar (start | stop; solo creadora)'],
    ['!staff', 'Lista dueña principal, owners, VIP y VIP temporales con tiempo restante (solo creadora)'],
    ['!cowners', 'Lista los comandos exclusivos de owner (owners)'],
    ['!programar', 'Programa apertura/cierre del grupo'],
    ['!delprogramar', 'Elimina una programación'],
    ['!cooldown', 'Quita el cooldown de buscaminas (solo creadora)'],
    ['!ping', 'Comprueba si el bot responde'],
    ['!menu', 'Este menú'],
    ['!lyrics <canción> <artista>', 'Busca la letra de una canción (alias !letra)'],
  ] },
  { key: 'ia', title: '🧠 IA y HD', items: [
    ['!hd', 'Mejora una imagen (responde a una imagen o envíala con !hd)'],
    ['!borroso', 'Difumina imagen, vídeo o sticker (responde; nivel 1-10, 10 = lo más borroso)'],
    ['!distorsion', 'Distorsiona imagen, vídeo o sticker como en mala calidad y satura el audio (responde; nivel 1-10, 10 = peor)'],
    ['!noviewoncesteal', 'Evita que otros usen .s/#s/!s en imágenes de ver una vez y borra su sticker (admins; on/off)'],
    ['!onlyadmin', 'El bot solo responde a los admins en el grupo (admins; on/off, apagado por defecto)'],
    ['!onlyviewonce', 'Borra las fotos y vídeos que no sean de ver una vez en el grupo (admins; on/off, apagado por defecto)'],
  ] },
  { key: 'interacciones', title: '💞 Interacciones', items: INTERACCIONES.map(i => [`!${i.key} @usuario`, `!${i.alias} @usuario · ${i.g}`]) },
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
!banbot @usuario [tiempo] — ignora sus comandos del bot en este grupo; !banbot list; !banbot unban @usuario
!banbotc @usuario [tiempo] — igual, en toda la comunidad (solo owners); !banbotc list; !banbotc unban @usuario
!banword @usuario palabras — prohíbe palabras
!unbanword @usuario — quita prohibiciones
!bansticker (responder sticker) — prohíbe sticker (owners: sin ámbito = este grupo; "comunidad" = grupos de la comunidad; "global" = todos; "nowarn" = sin #warn)
!unbansticker (responder sticker) — lo quita (solo dueña)
!banaudio (responder sticker o audio) — prohíbe solo el audio ("global" = todos los grupos)
!unbanaudio (responder sticker o audio) — quita el baneo de audio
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
  return await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: U.getBotName(), hasMediaAttachment: false },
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
  categorias: CATEGORIES,
  sendMenu,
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
