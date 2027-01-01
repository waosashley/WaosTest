const U = require('../lib/utils');
const INTERACCIONES = require('../lib/interacciones');

// Comandos ocultos: solo se muestran con !menu founder a la dueña principal. No están en CATEGORIES.
const FOUNDER = [
  ['!download list / get / delete <número>', 'Gestiona las descargas guardadas'],
  ['!mediafire <enlace>', 'Descarga un enlace de mediafire.com y lo guarda en !download'],
  ['!update', 'Descarga los cambios de GitHub, instala dependencias y reinicia el bot'],
  ['!sh <comando>', 'Ejecuta un comando en el servidor (también por privado)'],
  ['!panel', 'Abre la página web para configurar el bot y ver sus analíticas (enlace por privado; !panel stop la cierra; ni los testers pueden usarla)'],
  ['!dominio <subdominio> <token>', 'Pone una dirección fija de DuckDNS a !panel, !administracion y !scustom (por privado; !dominio explica cómo, !dominio off la quita)'],
  ['!glm / !glm stop', 'Abre la IA GLM en una terminal web, o la cierra; todo por susurro y sin reacciones (la conversación no se pierde; ni los testers pueden usarla)'],
  ['!vnc start / stop', 'Abre o cierra el escritorio del servidor en el navegador (enlace por privado, 1 h; ni los testers pueden usarlo)'],
  ['!fishaudio free / auto / paid', 'Elige si !teto, !miku, !mita, !cappie, !gru, !minion, !ladybug, !fernanfloo, !mrbeast, !sayori, !monika, !natsuki, !yuri, !vladimita, !natasha, !monica, !yasuri, !saori, !vanny, !misi, !pena, !penaandina, !luismiguela, !papitas, !adefesia, !loquendo y !pclub audio usan el modelo gratuito de Fish Audio, el de pago o el automático: gratis y, si llega a su tope, de pago, con aviso a la dueña (sin nada: muestra el modo actual)'],
  ['!setprefix <símbolo>', 'Cambia el prefijo de los comandos (ej. !setprefix #)'],
  ['!setbotname <nombre>', 'Cambia el nombre del bot que sale en el menú (alias !name)'],
  ['!tester add @usuario [tiempo]', 'Da acceso a todos los comandos, incluido el servidor (solo la dueña principal)'],
  ['!tester del @usuario', 'Quita el rol de tester'],
  ['!owner add @usuario [tiempo]', 'Da privilegios de dueña, menos los comandos exclusivos (sin tiempo = permanente)'],
  ['!owner del @usuario', 'Quita el rol de owner'],
  ['!vip add @usuario [tiempo]', 'Da acceso a los comandos de staff (sin tiempo = permanente; ej. 1h, 7d)'],
  ['!vip del @usuario', 'Quita el rol de VIP'],
  ['!tester list / !owner list / !vip list', 'Muestra quién tiene cada rol (!staff los muestra todos)'],
  ['!subbot add @usuario', 'Permite a alguien usar los comandos del subbot (global)'],
  ['!subbot del @usuario', 'Quita el acceso de alguien a los comandos del subbot'],
  ['!subbot list', 'Muestra quién puede usar los comandos del subbot'],
  ['!subbot on|off', 'Enciende o apaga el subbot sin borrar su sesión'],
  ['!instrumental', 'Separa la voz y devuelve el instrumental (responde a un audio)'],
];

// key: argumento de !menu <key>; items: [comando, descripción corta]
const CATEGORIES = [
  { key: 'moderacion', title: 'Moderación', items: [
    ['!kick', 'Saca a alguien del grupo (@usuario)'],
    ['!kickall', 'Vacía el grupo: expulsa a todos menos admins y protegidos (dueña y owners; doble confirmación)'],
    ['!warn', 'Advertencia; a la tercera se va (@usuario)'],
    ['!mute', 'Cierra el grupo, o silencia a @usuario'],
    ['!unmute', 'Abre el grupo, o desilencia a @usuario'],
    ['!open', 'Abre el grupo ahora o dentro de un tiempo: !open, !open 1m, !open 1h30m (!open cancelar para anularlo)'],
    ['!close', 'Cierra el grupo ahora o dentro de un tiempo: !close, !close 1m, !close 1h30m (!close cancelar para anularlo)'],
    ['!mutelist', 'Lista de silenciados'],
    ['!delmsg', 'Borra los mensajes recientes de @usuario (opcional: 1h, 30m…)'],
    ['!mutec', 'Silencia a @usuario en toda la comunidad'],
    ['!unmutec', 'Quita el silencio de comunidad a @usuario'],
    ['!banbot @usuario [tiempo] | list | unban @usuario', 'Ignora los comandos de @usuario en el bot (este grupo; admins)'],
    ['!banbotc @usuario [tiempo] | list | unban @usuario', 'Ignora los comandos de @usuario en el bot en toda la comunidad'],
    ['!nsfwdetector on|off (alias !nd)', 'Borra fotos, documentos de imagen, stickers, GIFs y vídeos +18 y los reenvía a las alertas (apagado por defecto)'],
    ['!nd check', 'Responde a un archivo para ver si es +18 según la API y si está en las excepciones'],
    ['!nd exeption add', 'Responde a un archivo para que el detector +18 no lo borre en ningún grupo'],
    ['!nd exeption del', 'Responde a un archivo o usa !nd exeption del <número> para quitar la excepción'],
    ['!nd exeption list', 'Muestra las excepciones +18 globales'],
    ['!administracion', 'Página web para administrar tus comunidades y grupos (admins). El enlace solo lo ves tú y se confirma con un código'],
    ['!administracion salir', 'Cierra tu página de administración y anula el enlace'],
  ] },
  { key: 'filtros', title: 'Filtros', items: [
    ['!banword', 'Prohíbe palabras a @usuario'],
    ['!unbanword', 'Quita las prohibiciones de @usuario'],
    ['!banwordgroup', 'Prohíbe una palabra en todo el grupo'],
    ['!unbanwordgroup', 'Quita una palabra prohibida del grupo'],
    ['!listbanwords', 'Lista las palabras prohibidas'],
    ['!check', 'Responde a un mensaje para ver por qué está baneado'],
  ] },
  { key: 'stickers', title: 'Stickers', items: [
    ['!bansticker', 'Prohíbe un sticker (ámbitos: grupo, comunidad o global; responde al sticker; nowarn para no dar #warn)'],
    ['!unbansticker', 'Quita la prohibición (responde al sticker)'],
    ['!banaudio', 'Prohíbe el audio de un sticker o un audio (responde a él; no borra la imagen; ámbito "global" o "com" para todos los grupos)'],
    ['!unbanaudio', 'Quita la prohibición de un audio (responde al sticker o al audio)'],
    ['!banimagen', 'Prohíbe una imagen (responde a la imagen; nowarn = sin #warn)'],
    ['!unbanimagen', 'Quita la prohibición de una imagen (responde a la imagen)'],
    ['!bannedimages', 'Te envía en privado las imágenes baneadas del grupo'],
    ['!stickerwarns', 'Activa o desactiva los #warn por stickers baneados en el grupo (on/off)'],
    ['!bannedstickers', 'Muestra los stickers baneados: este grupo, comunidad o global'],
    ['!addcmd', 'Registra un sticker como comando: !addcmd !comando'],
    ['!delcmd', 'Elimina un sticker-comando (responde al sticker)'],
    ['!listcmd', 'Lista los sticker-comandos'],
    ['!tomp3', 'Extrae el audio de un sticker con sonido y lo envía como MP3 (responde al sticker)'],
    ['!topdf <nombre>', 'Convierte una imagen en PDF con el nombre que escribas, sin poner .pdf (responde a la imagen)'],
    ['!topdf multi <nombre>', 'Junta varias imágenes en un PDF: responde a cada una con su número (1, 2, 3…) y escribe «listo» para recibirlo'],
    ['!tovideo', 'Convierte un sticker en vídeo MP4; si tiene sonido, lo incluye completo (responde al sticker)'],
    ['!tomp4', 'Igual que !tovideo: envía el sticker como vídeo MP4 y con su audio si lo tiene (responde al sticker)'],
    ['!s', 'Convierte una imagen, vídeo/GIF (máx. 10 s) o sticker en sticker (responde al archivo)'],
    ['!lottie', 'Convierte una animación Lottie en sticker animado: responde a un archivo .json, .lottie o .tgs, o !lottie <enlace directo>'],
    ['!sa', 'Sticker con sonido (audio + foto/video/sticker)'],
    ['!sav', 'Sticker con el audio de un video'],
  ] },
  { key: 'stickerscustom', title: 'Stickers Custom', items: [
    ['!saoristicker <texto>', 'Texto dentro del globo de Saori; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!ashppie <texto>', 'Texto dentro del globo de Ashppie; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!cloe <texto>', 'Texto dentro del globo de Cloe; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!kenia <texto>', 'Texto dentro del globo de Kenia; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!mkenia <texto>', 'Texto dentro del globo de Mkenia; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!punky <texto>', 'Texto dentro del globo de Punky; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!veronica <texto>', 'Texto dentro del globo de Verónica; responde a sticker, imagen o video (usa $m para arriba y abajo)'],
    ['!scustom', 'Crea y edita tus propios stickers en un editor web: personaje, globo, fondos y letras. El enlace sale en el grupo, pero solo lo ves tú'],
    ['!scustom @usuario texto', 'Sticker con la foto de perfil y el nombre del usuario (no se guarda; puedes responder a un sticker, imagen o video). !scustom yo texto: contigo'],
    ['!scustom salir', 'Cierra tu editor de stickers y anula el enlace'],
  ] },
  { key: 'audio', title: 'Audio', items: [
    ['!fast <factor>', 'Acelera un audio o vídeo respondido: !fast 1.25x (de 1 a 10)'],
    ['!slow <factor>', 'Ralentiza un audio o vídeo respondido: !slow 1.5x (de 1 a 10)'],
    ['!modvoice', 'Cambia el tono de un audio: aguda/grave 1-12'],
    ['!cutaudio', 'Corta un audio: !cutaudio 00:25 01:20 (o !ca / !cut 00:25 para quitar solo el inicio)'],
    ['!cutv', 'Corta un vídeo: !cutv 00:25 01:20 (o !cutv 00:25 para quitar solo el inicio)'],
    ['!scutv', 'Igual que !cutv, pero devuelve el recorte como sticker (máximo 8 segundos)'],
    ['!loquendo', 'Texto a nota de voz con la voz de Loquendo (!loquendo <texto>)'],
    ['!teto', 'Texto a nota de voz con la voz de Kasane Teto; la IA pone la emoción o la eliges tú: !teto (triste) <texto>. Hay feliz, triste, sorprendida, asustada, enojada y normal'],
    ['!sayori', 'Texto a nota de voz con la voz de Sayori (Doki Doki Literature Club), con las mismas emociones que !teto: !sayori (feliz) <texto>'],
    ['!monika', 'Texto a nota de voz con la voz de Monika (Doki Doki Literature Club), con las mismas emociones que !teto: !monika (feliz) <texto>'],
    ['!vladimita', 'Texto a nota de voz con la voz un poco robótica de Vladimita, con las mismas emociones que !teto: !vladimita (feliz) <texto>'],
    ['!saori', 'Texto a nota de voz con la voz de Saori (The P-Club), con las mismas emociones que !teto: !saori (feliz) <texto>'],
    ['!vanny / !misi / !pena / !penaandina / !luismiguela / !papitas / !adefesia', 'Texto a nota de voz con otros personajes de The P-Club, con las mismas emociones que !teto: !vanny (enojada) <texto>'],
    ['!mita', 'Texto a nota de voz con la voz de Mita (MiSide), con las mismas emociones que !teto: !mita (feliz) <texto>'],
    ['!cappie', 'Texto a nota de voz con la voz de Cappie (MiSide), con las mismas emociones que !teto: !cappie (feliz) <texto>'],
    ['!gru', 'Texto a nota de voz con la voz de Gru (Mi villano favorito), con las mismas emociones que !teto: !gru (enojada) <texto>'],
    ['!minion', 'Texto a nota de voz con la voz de un Minion, con las mismas emociones que !teto: !minion (feliz) <texto> (alias !minions)'],
    ['!ladybug', 'Texto a nota de voz con la voz de Ladybug (Miraculous) en español latino, con las mismas emociones que !teto: !ladybug (feliz) <texto> (alias !marinette)'],
    ['!fernanfloo', 'Texto a nota de voz con la voz de Fernanfloo, con las mismas emociones que !teto: !fernanfloo (feliz) <texto> (alias !fernan)'],
    ['!mrbeast', 'Texto a nota de voz con la voz de MrBeast en español latino, con las mismas emociones que !teto: !mrbeast (feliz) <texto>'],
    ['!miku', 'Texto a nota de voz con la voz de Hatsune Miku, con las mismas emociones que !teto: !miku (feliz) <texto>'],
    ['!natasha', 'Texto a nota de voz con la voz de Natasha, con las mismas emociones que !teto: !natasha (feliz) <texto>'],
    ['!natsuki', 'Texto a nota de voz con la voz de Natsuki (Doki Doki Literature Club), con las mismas emociones que !teto: !natsuki (enojada) <texto>'],
    ['!yuri', 'Texto a nota de voz con la voz de Yuri (Doki Doki Literature Club), con las mismas emociones que !teto: !yuri (asustada) <texto>'],
    ['!monica', 'Texto a nota de voz con la voz de Monica (P Club, distinta de !monika), con las mismas emociones que !teto: !monica (feliz) <texto>'],
    ['!yasuri', 'Texto a nota de voz con la voz de Yasuri, con las mismas emociones que !teto: !yasuri (feliz) <texto>'],
    ['!replace', 'Reemplaza el audio de un vídeo: responde a un vídeo con !replace y luego a un audio (o al revés)'],
    ['!lienzo', 'Lienzo gigante y permanente en una página, para dibujar todos a la vez: pinceles, capas, borrador, dedo, relleno, selección, transformar, simetría, texto y fotos. Puedes reservar una zona solo para ti. El enlace es personal y solo hace falta una vez en cada aparato (alias: !mural)'],
    ['!lienzo status', 'Foto del lienzo entero, cuándo fue el último trazo y quiénes pintaron hace poco'],
    ['!videoeditor', 'Editor de video completo en una página, cómodo en el móvil: cortar, unir, textos, canciones y videos de YouTube, stickers de StickerLy y Telegram, voces del P-Club, subtítulos automáticos animados, filtros, transiciones, croma, voces y más. Puedes responder a un video, foto o audio, o subirlos ahí. Al final lo descargas, lo envías al grupo o a tu privado (alias: !ve)'],
  ] },
  { key: 'multimedia', title: 'Multimedia y descargas', items: [
    ['!download', 'Descarga de Facebook, TikTok, X/Twitter o Instagram y la envía (alias !tt !fb !ig !x). No se guarda; !download save <enlace> lo guarda'],
    ['!ttmp3', 'Descarga el audio de un video de TikTok en MP3: !ttmp3 <enlace>'],
    ['!drama', 'Dramas de Dailymotion en español: !drama <texto o enlace>. Eliges 1 (📁 archivo completo) o 2 (🎞️ en partes). Prioriza versiones en español y ofrece cambio a español (A) si el enlace está en inglés'],
    ['!mp4', 'Descarga video: !mp4 <nombre o link>'],
    ['!ytmp4', 'Descarga video de YouTube: !ytmp4 <nombre o enlace>'],
    ['!playcall @usuario <canción>', 'Llama a esa persona por WhatsApp y le pone la canción en cuanto contesta (solo owners y VIP; !playcall stop cuelga y !playcall off evita que te llamen)'],
    ['!playcallweb', 'Página para llamar: elige grupo y persona, ponle canciones y las voces del bot, oye lo que dice y disfraza al bot con otro nombre y foto (solo owners y VIP; la dueña principal también puede llamar con el subbot; alias !pcw)'],
    ['!ytmp3', 'Descarga audio de YouTube: !ytmp3 <nombre o enlace> (alias !playaudio, !ytplay)'],
    ['!pinvideo', 'Video aleatorio de Pinterest para una búsqueda, sin repetir los que ya salieron en el grupo: !pinvideo <texto>'],
    ['!pin <texto>', 'Busca imágenes de Pinterest y las envía en un álbum, sin repetir las que ya salieron en el grupo'],
    ['!imagen', 'Busca una imagen (!imagen texto)'],
    ['!buscarsticker', 'Busca packs de stickers por nombre: !buscarsticker <texto>'],
    ['!tsearch', 'Busca packs de Telegram y envía el que elijas: !tsearch <texto>'],
    ['!packsticker', 'Envía los stickers de un pack encontrado con !buscarsticker'],
    ['!repack', 'Reempaca un pack citado con otro nombre y autor: !repack <descripción> | <Autor>'],
    ['!apk', 'Busca una app y envía su APK: !apk <nombre>'],
    ['!xapktoapk help', 'Convierte un .xapk citado: 1 extrae, 2 fusiona y firma'],
  ] },
  { key: 'juegos', title: 'Juegos', items: [
    ['!arcade piano', 'Piano libre y modo Ritmo con villancicos y melodías retro'],
    ['!arcade pianotiles', 'Toca fichas oscuras sin fin y cada vez más rápido'],
    ['!arcade clicker', 'Núcleo Astral: mejoras, combos, cometas y ascensión'],
    ['!buscaminas', 'facil / medio / dificil / multi (ej. A1 e, A1 b)'],
    ['!triviamath', 'Trivia (rank / stop), alias !tm'],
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
  { key: 'maker', title: 'Maker', items: [
    ['!blur', 'Difumina la foto de perfil (@usuario o tú)'],
    ['!hornycard', 'Tarjeta "horny" con la foto de perfil'],
    ['!itssostupid', 'Meme "it\'s so stupid" con texto (!itssostupid texto)'],
    ['!simpcard', 'Tarjeta "simp" con la foto de perfil'],
    ['!lolice', 'Foto de perfil con la alerta "¡Llamen a la policía!"'],
    ['!pixel', 'Pixela tu foto de perfil (!pixel comentario)'],
    ['!ytcomment', 'Comentario falso de YouTube (!ytcomment texto)'],
    ['!txt', 'Escribe texto en un cristal empañado (!txt texto o responde a un mensaje)'],
    ['!qc', 'Convierte un mensaje citado en sticker tipo chat (con foto de perfil); si citas un audio, sticker animado con sonido. Con !qc +número "alias" mensaje se puede usar con cualquier número'],
  ] },
  { key: 'grupo', title: 'Grupo', items: [
    ['!tagall', 'Menciona a todos (con texto opcional)'],
    ['!hidetag', 'Menciona a todos sin mostrar la lista'],
    ['!promote', 'Hace admin a @usuario'],
    ['!promotec', 'Hace admin a @usuario en todos los grupos de la comunidad (admins de la comunidad y staff)'],
    ['!demote', 'Quita admin a @usuario'],
    ['!infogrupo', 'Información del grupo'],
    ['!bienvenida', 'on / off / texto <mensaje> / ver (usa {user} y {grupo})'],
    ['!despedida', 'on / off / texto <mensaje> / ver (usa {user} y {grupo})'],
    ['!autorespuesta', 'palabra | respuesta, del <palabra>, list'],
  ] },
  { key: 'economia', title: 'Economía', items: [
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

  { key: 'gacha', title: 'Gacha', items: [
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
    ['!gacha del <nombre>', 'Borra un personaje personalizado del gacha en todos los grupos'],
    ['!gacha edit <nombre> <campo> <valor>', 'Cambia nombre, fuente, valor, genero o probabilidad (1/N) de un personalizado'],
    ['!gacha ajustar', 'Pasa a 1/500 los personajes personalizados con probabilidad menor a 1/150'],
    ['!gacha reset', 'Reinicia el progreso del gacha en este grupo (dueños, valores, cooldowns)'],
    ['!gacha restore', 'Deshace el último !gacha reset del grupo'],
    ['!gacha probs', 'Muestra el nombre y la probabilidad (1/N) de cada personaje personalizado'],
    ['!gacha on/off', 'Admins: activa o apaga el gacha en este grupo (apagado por defecto)'],
  ] },
  { key: 'diversion', title: 'Diversión', items: [
    ['!puertas [meta]', 'Juego de 2 jugadores: gana quien llega antes a la meta de vidas (1-50, por defecto 10)'],
    ['!dado', 'Tira un dado (!dado [caras])'],
    ['!moneda', 'Cara o cruz'],
    ['!8ball', 'Bola mágica: !8ball <pregunta>'],
    ['!reverso', 'Escribe el texto al revés'],
    ['!mayus', 'Texto en mayúsculas'],
    ['!ascii', 'Texto en arte ASCII (máx. 40 caracteres)'],
    ['!qr', 'Genera un código QR de un texto o enlace'],
    ['!recordar', 'Recordatorio: !recordar 10m <texto> (máx. 7d)'],
  ] },
  { key: 'utilidades', title: 'Utilidades', items: [
    ['!blockcmd', 'Bloquea un comando en el grupo'],
    ['!unblockcmd', 'Desbloquea un comando en el grupo'],
    ['!blockcmdlist', 'Lista los comandos bloqueados'],
    ['!setmod', 'Define el bot de moderación que lee !warnlimit (off = quitar)'],
    ['!warnlimit', 'Expulsa al llegar a N advertencias del bot de moderación (número | off)'],
    ['!record', 'Graba los mensajes del grupo y envía un .txt al parar (start | stop)'],
    ['!staff', 'Lista la dueña, los testers, los owners y los VIP, con el tiempo restante de los temporales'],
    ['!cowners', 'Lista los comandos para owners y VIP'],
    ['!programar', 'Programa apertura/cierre del grupo'],
    ['!delprogramar', 'Elimina una programación'],
    ['!cooldown', 'Quita el cooldown de buscaminas'],
    ['!ping', 'Comprueba si el bot responde'],
    ['!menu', 'Este menú'],
    ['!lyrics <canción> <artista>', 'Busca la letra de una canción (alias !letra)'],
  ] },
  { key: 'ia', title: 'IA y HD', items: [
    ['!ia <pregunta>', 'Responde con la IA usando el historial del grupo o el perfil activo (!ia add/sel/list). Si pides "reproduce <canción>", envía el audio'],
    ['!ia priv <pregunta>', 'La pregunta queda en el grupo, pero la respuesta solo la ves tú. También con !ia2 priv (owners y VIP)'],
    ['!ia help', 'Muestra los comandos de !ia, sus perfiles y el chat temporal'],
    ['!ia disable', 'Inicia un chat temporal desde cero para !ia y !ia2. Usa !ia history para volver al historial normal'],
    ['!ia2 <pregunta>', 'Igual que !ia pero usando DeepSeek como motor'],
    ['!autoencuesta', 'Responde a un mensaje o a una foto y la IA crea una encuesta con eso. Puedes decirle cómo: !autoencuesta con 3 opciones; o darle un tema sin responder a nada'],
    ['!jam <personaje>', 'Responde a un audio, video o canción y le cambia la voz con Jammable: !jam saori. Voces fijas: saori, luis miguela, monica, vanny, vladimita, natasha, yasuri, misi, pena, papitas, adefesia, calamardo, bob esponja, goku, gru, ladybug, fernanfloo, mrbeast, teto y cappie. Con !jam list las ves todas, con !jam voces <nombre> buscas más, !jam goku mujer ajusta la voz si la canción la canta una mujer (u hombre), y !jam miku +5 sube el tono. Gasta saldo (solo dueña y owners)'],
    ['!jam2 <voz>', 'Igual que !jam, pero con el plan ilimitado de la web de Jammable: responde a un audio o video con !jam2 saori. Si es un video, vuelve el video con la voz cambiada (!jam2 saori audio manda solo el sonido). Para un dueto, trío o más (hasta 6 voces), !jam2 saori + goku: Jammable reparte quién canta cada parte. !jam2 miku +5 sube el tono y !jam2 saori hombre (o mujer) lo ajusta según quién canta la original. Si la web falla, usa el API de pago y avisa. !jam2 login, estado y logout son solo para la dueña'],
    ['!encuestaimg', 'Te manda en privado una página para armar una encuesta con una foto en cada opción y elegir a qué grupo va, sin que nadie la vea antes (admins)'],
    ['!size <número>', 'Responde a un mensaje largo y la IA lo resume para que quepa en ese número de caracteres: !size 2000'],
    ['!ia2 help', 'Muestra los comandos de DeepSeek, chat temporal compartido con !ia y roleplay'],
    ['!ia2 roleplay create|list|delete|on|off|bot|modo', 'Roleplays de DeepSeek con su propio historial (solo owners)'],
    ['!ia2 add|rename|remove @usuario <rol>', 'Gestiona participantes de un roleplay (nombre de personaje opcional)'],
    ['!pclub <mensaje>', 'Habla con el elenco de The P-Club o pregunta por la serie; también ven la foto a la que respondas (!pclub on para activarla, solo owners)'],
    ['!pclub guion <diálogos>', 'Interpretan con voz un guion ya escrito, sin cambiarlo: [NATSUKI — Gritando] y debajo lo que dice, o Saori: hola. También respondiendo al mensaje que lo tenga'],
    ['!pclub escena <idea>', 'El elenco de The P-Club improvisa un mini episodio con tu idea. Si nombras a Miku, Teto u otra voz del bot, también actúa'],
    ['!pclub web', 'Página para montar un escenario en el grupo: qué pasa (una boda, un juicio...), qué personajes y voces salen y qué papel hace cada uno, también la gente del grupo. Se adaptan a lo que se hable (admins; !pclub web off lo termina)'],
    ['!pclub modo solo|grupo|unificado', 'Para todo el grupo: en The P-Club contesta un solo personaje, los demás también se meten, o hablan todos en un solo audio (lo cambian los admins)'],
    ['!pclub register <nombre>', 'El elenco de The P-Club te llamará por ese nombre en todos los grupos (!pclub unregister lo quita)'],
    ['!pclub limit <número>', 'Máximo de palabras en cada respuesta de The P-Club y en las voces del elenco (!saori, !vanny...) en el grupo, de 5 a 300 (solo owners, y a ellos no les afecta; !pclub limit off lo quita)'],
    ['!pclub elenco', 'Personajes de The P-Club disponibles y cuáles tienen voz'],
    ['!pclub audio on|off', 'El elenco de The P-Club contesta con notas de voz (solo owners; la dueña y los owners siempre lo tienen con audio)'],
    ['!hd', 'Mejora una imagen (responde a una imagen o envíala con !hd)'],
    ['!img <búsqueda>', 'Busca imágenes en Google con lo que le escribas'],
    ['!img2 <descripción>', 'Dibuja lo que le pidas con IA, en estilo anime. Ejemplo: !img2 chica de pelo rosa con suéter en un café. Responde a una imagen (o foto de una sola vista) y te la edita: !img2 traje elegante; con !img2 0.8 ajustas cuánto cambia. Máximo 12 dibujos al día por persona (el staff no tiene límite)'],
    ['!borroso', 'Difumina imagen, vídeo o sticker (responde; nivel 1-10, 10 = lo más borroso)'],
    ['!distorsion', 'Distorsiona imagen, vídeo o sticker como en mala calidad y satura el audio (responde; nivel 1-10, 10 = peor)'],
    ['!noviewoncesteal', 'Evita que otros usen .s/#s/!s en imágenes de ver una vez y borra su sticker (on/off)'],
    ['!onlyadmin', 'El bot solo responde a los admins en el grupo (on/off, apagado por defecto)'],
    ['!onlyviewonce', 'Borra las fotos y vídeos que no sean de ver una vez en el grupo (on/off, apagado por defecto)'],
  ] },
  { key: 'interacciones', title: 'Interacciones', items: INTERACCIONES.map(i => [`!${i.key} @usuario`, `!${i.alias} @usuario, ${i.g}`]) },
];

const findCategory = key => CATEGORIES.find(c => c.key === key);

const PARAMS_TEXT = `*Comandos con parámetros*

!kick @usuario: saca a alguien
!warn @usuario: advertencia (3 y se va)
!mute @usuario: silencia a alguien
!unmute @usuario: desilencia
!delmsg @usuario [tiempo]: borra sus mensajes (ej. !delmsg @usuario 1h)
!mutec @usuario [tiempo]: silencia en toda la comunidad
!unmutec @usuario: quita el silencio de comunidad
!promotec @usuario: admin en todos los grupos de la comunidad
!banbot @usuario [tiempo]: ignora sus comandos del bot en este grupo; !banbot list; !banbot unban @usuario
!banbotc @usuario [tiempo]: igual, en toda la comunidad; !banbotc list; !banbotc unban @usuario
!banword @usuario palabras: prohíbe palabras
!unbanword @usuario: quita prohibiciones
!bansticker (responder sticker): prohíbe sticker (ámbitos: grupo, "comunidad" o "global"; "nowarn" = sin #warn)
!unbansticker (responder sticker): lo quita
!banaudio (responder sticker o audio): prohíbe solo el audio ("global" = todos los grupos)
!unbanaudio (responder sticker o audio): quita el baneo de audio
!stickerwarns on|off: activa o desactiva los #warn por stickers baneados en el grupo
!addcmd !comando (responder sticker): registra sticker
!delcmd (responder sticker): elimina comando
A1 e: excava la casilla A1 (durante una partida)
A1 b: pone o quita bandera (durante una partida)
A1e B2e C3b: varias jugadas en un mensaje
!buscaminas multi facil: multijugador por turnos (2 a 4)
!cooldown @usuario off: quita cooldown de buscaminas
!ytcomment texto: comentario falso de YouTube
!txt texto: escribe texto en la imagen (o responde a un mensaje)`;

const ICONOS = { moderacion: '🛡️', filtros: '🚫', stickers: '🖼️', stickerscustom: '🎨', audio: '🎵', multimedia: '📥', juegos: '🎮', maker: '🛠️', grupo: '👥', economia: '💰', gacha: '🎴', diversion: '🎉', utilidades: '🧰', ia: '🤖', interacciones: '💬' };
const icono = c => ICONOS[c.key] || '📁';
// En un móvil caben unos 20 caracteres de estos por línea: con más, el recuadro se parte en dos.
const BORDE = '═'.repeat(14);
const ENCABEZADO = t => `╔${BORDE}╗\n  ${t}\n╚${BORDE}╝`;

const mainBody = () =>
  `${ENCABEZADO('📜 LISTA DE COMANDOS')}\n\n` +
  CATEGORIES.map(c => `${icono(c)} *${c.title}*\n   ╰➤ ${U.getPrefix()}menu ${c.key}`).join('\n\n') +
  `\n\n⌨️ *Con parámetros*\n   ╰➤ ${U.getPrefix()}menu params\n\n✨ Prefijo: ${U.getPrefix()}`;

const categoryBody = c =>
  `${ENCABEZADO(`${icono(c)} ${c.title.toUpperCase()}`)}\n\n` +
  c.items.map(([cmd, d]) => `▸ *${U.aPrefijo(cmd)}*\n   _${d}_`).join('\n\n') +
  `\n\n🔙 Volver: ${U.getPrefix()}menu`;

const MAX_FILAS = 10;
const recortar = (texto, limite) => {
  const letras = Array.from(texto);
  return letras.length <= limite ? texto : `${letras.slice(0, limite - 1).join('')}…`;
};
const fila = (title, description, id) => ({
  title: recortar(U.aPrefijo(title), 24),
  description: recortar(U.aPrefijo(description), 72),
  id,
});

function secciones(titulo, filas) {
  const salida = [];
  for (let i = 0; i < filas.length; i += MAX_FILAS) {
    salida.push({ title: i ? `${titulo} · ${salida.length + 1}` : titulo, rows: filas.slice(i, i + MAX_FILAS) });
  }
  return salida;
}

// Baileys 7.0.0-rc14: sendMessage no soporta listMessage/interactiveMessage,
// así que se envía con relayMessage + nodo biz (single_select nativo).
async function sendMenu({ sock, groupJid, body, buttonTitle, sections, footer }) {
  const secciones = sections.map(s => ({
    ...s,
    rows: s.rows.map(r => ({ ...r, title: U.aPrefijo(r.title), description: U.aPrefijo(r.description), id: U.aPrefijo(r.id) })),
  }));
  const buttonParamsJson = JSON.stringify({ title: buttonTitle, sections: secciones });
  return await sock.relayMessage(groupJid, {
    interactiveMessage: {
      header: { title: U.getBotName(), hasMediaAttachment: false },
      body: { text: U.aPrefijo(body) },
      ...(footer ? { footer: { text: U.aPrefijo(footer) } } : {}),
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

async function tarjeta(ctx, opciones, respaldo) {
  try {
    return await sendMenu({ sock: ctx.sock, groupJid: ctx.groupJid, ...opciones });
  } catch (e) {
    console.error('[MENU-LISTA]', e.message);
    return ctx.reply({ text: U.aPrefijo(respaldo) });
  }
}

module.exports = {
  name: 'menu',
  aliases: ['help', 'comandos'],
  public: true,
  categorias: CATEGORIES,
  principales: FOUNDER,
  sendMenu,
  run: async ctx => {
    const { args, reply, senderJid, senderPn } = ctx;
    const arg = (args[0] || '').toLowerCase();

    if (arg === 'params') return reply({ text: U.aPrefijo(PARAMS_TEXT) });
    if (arg === 'texto') return reply({ text: U.aPrefijo(mainBody()) });

    // Si no es la dueña, cae al menú normal sin revelar que existe
    if (arg === 'founder' && U.esPrincipalReal(senderJid, senderPn)) {
      return reply({ text: U.aPrefijo(`*Comandos principales*\n\n` + FOUNDER.map(([cmd, d]) => `*${cmd}*\n${d}`).join('\n\n')) });
    }

    const category = findCategory(arg);
    if (category) {
      if (args[1]?.toLowerCase() === 'texto') return reply({ text: U.aPrefijo(categoryBody(category)) });
      const base = `!menu ${category.key}`;
      const seleccionado = /^[1-9]\d*$/.test(args[1] || '') ? category.items[Number(args[1]) - 1] : null;
      if (seleccionado) {
        const [cmd, descripcion] = seleccionado;
        const body = `${ENCABEZADO(`${icono(category)} ${category.title.toUpperCase()}`)}\n\n⌨️ *${U.aPrefijo(cmd)}*\n${descripcion}`;
        return tarjeta(ctx, {
          body,
          buttonTitle: '🧭 Navegar',
          sections: [{ title: 'Navegación', rows: [
            fila('↩️ Volver a la categoría', category.title, base),
            fila('🏠 Menú principal', 'Ver todas las categorías', '!menu'),
          ] }],
        }, `${body}\n\n🔙 ${base}`);
      }

      const filas = category.items.map(([cmd, desc], i) => fila(cmd, desc, `${base} ${i + 1}`));
      return tarjeta(ctx, {
        body: `${ENCABEZADO(`${icono(category)} ${category.title.toUpperCase()}`)}\n\n📋 *${filas.length} comandos* · toca uno para ver cómo se usa.`,
        buttonTitle: '📋 Ver comandos',
        sections: [...secciones('Comandos', filas), { title: 'Navegación', rows: [
          fila('🏠 Menú principal', 'Ver todas las categorías', '!menu'),
          fila('📝 Ver en texto', 'Ver la categoría completa', `${base} texto`),
        ] }],
      }, categoryBody(category));
    }

    const filas = CATEGORIES.map(c => fila(`${icono(c)} ${c.title}`, `${c.items.length} comandos`, `!menu ${c.key}`));
    const total = CATEGORIES.reduce((suma, c) => suma + c.items.length, 0);
    return tarjeta(ctx, {
      body: `${ENCABEZADO('✦ MENÚ DE COMANDOS ✦')}\n\n📚 *${filas.length} categorías* · *${total} comandos*\nElige una categoría para explorar el bot.`,
      footer: `✨ Prefijo: ${U.getPrefix()} · !menu texto`,
      buttonTitle: '📂 Elegir categoría',
      sections: [...secciones('Categorías', filas), { title: 'Ayuda', rows: [
        fila('⌨️ Con parámetros', 'Ejemplos de comandos con argumentos', '!menu params'),
        fila('📝 Ver en texto', 'Abrir la versión clásica del menú', '!menu texto'),
      ] }],
    }, mainBody());
  },
};
