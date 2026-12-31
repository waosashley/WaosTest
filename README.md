<div align="center">

<img src="assets/banner.png" alt="Ashppie Bot: Ashppie, Cloe, Verónica, Punky, Kenia, Mkenia y Saori junto a un globo que dice !menu" width="100%">

**Bot de WhatsApp para grupos: modera, crea stickers, descarga música y vídeos, y trae juegos, economía y gacha.**

![Node.js 22.13+](https://img.shields.io/badge/Node.js-22.13%2B-1a1320?logo=nodedotjs&logoColor=white)
![Baileys 7](https://img.shields.io/badge/Baileys-7-e815d8)
![Prefijo !](https://img.shields.io/badge/prefijo-!-f6b7a4)

[Comandos](#comandos) · [Instalación](#instalación) · [Configuración](#configuración) · [YouTube](#youtube) · [Datos y respaldo](#datos-y-respaldo)

</div>

## Comandos

Hay más de 300. Escribe `!menu` en un grupo para verlos todos, o `!menu <categoría>` para ir directo a una, por ejemplo `!menu stickers`.

| Categoría | Qué puedes hacer | Prueba con |
| :-- | :-- | :-- |
| 🛡️ **Moderación** | Advertir, silenciar, expulsar y borrar contenido +18 | `!warn` `!mute` `!nd on` |
| 🚫 **Filtros** | Prohibir palabras, stickers, imágenes o audios | `!banword` `!bansticker` |
| 🎨 **Stickers** | Crear stickers, también con sonido o con los personajes | `!s` `!sa` `!ashppie` |
| 🎧 **Audio y vídeo** | Cortar, acelerar, cambiar la voz y un editor de video web | `!cutaudio` `!modvoice` `!videoeditor` |
| 📞 **Llamadas** | Llamar a alguien y ponerle canciones o voces, también desde una página | `!playcall` `!playcallweb` |
| 📥 **Descargas** | YouTube, TikTok, Instagram, Facebook, X y Pinterest | `!playaudio` `!download` `!pin` |
| 🎮 **Juegos** | Ajedrez, buscaminas, batalla naval, Akinator y arcade | `!ajedrez` `!buckshot` `!akinator` |
| 💰 **Economía** | Trabajar, apostar, robar y comprar en la tienda | `!work` `!slots` `!shop` |
| 💖 **Gacha** | Coleccionar waifus y videojuegos | `!rw` `!rg` `!harem` |
| 🤖 **IA** | Preguntar con el contexto del grupo y mejorar imágenes | `!ia` `!ia2` `!hd` |
| 👥 **Grupo** | Bienvenidas, menciones, respuestas y horarios | `!bienvenida` `!tagall` `!programar` |

> [!TIP]
> La economía, el gacha y el detector +18 vienen apagados. Un admin los activa en cada grupo con `!economy on`, `!gacha on` y `!nd on`.

<details>
<summary><b>Stickers con los personajes</b></summary>
<br>

Responde a una imagen, un vídeo o un sticker con el nombre del personaje y tu texto, que aparecerá en su globo. Usa `$m` para poner texto arriba y abajo.

```text
!ashppie hola a todos
!saoristicker    !cloe    !kenia    !mkenia    !punky    !veronica
```

Con `!scustom` cualquiera puede crear los suyos en un editor web, sin instalar nada: el bot le manda en el mismo grupo un enlace a su perfil que solo esa persona puede ver. Ahí pone y arrastra su personaje, elige entre 20 globos, fondos por dentro y por detrás (o ninguno), la letra y los colores, y lo guarda como comando propio, por ejemplo `!smiau hola`. Para volver a editar, basta con escribir `!scustom` otra vez.

`!scustom @usuario texto` no abre el editor: hace al momento un sticker con la foto de perfil y el nombre de esa persona. También se puede responder a un sticker, imagen o video, y `!scustom yo texto` usa los tuyos.

</details>

<details>
<summary><b>Juegos para el grupo</b></summary>
<br>

| Juego | Comando |
| :-- | :-- |
| Ajedrez | `!ajedrez` |
| Batalla naval | `!battleship` |
| Conecta 4 | `!conecta4` |
| Buscaminas, solo o en grupo | `!buscaminas` |
| Buckshot Roulette | `!buckshot` |
| Ruleta rusa, con o sin expulsión | `!ruletarusa` `!ruletafake` |
| Ahorcado y palabra revuelta | `!ahorcado` `!palabra` |
| Trivia matemática | `!triviamath` |
| Akinator | `!akinator` |
| Piano, Piano Tiles y Clicker | `!arcade piano` `!arcade pianotiles` `!arcade clicker` |

</details>

<details>
<summary><b>Convertir XAPK en APK</b></summary>
<br>

Responde a un documento `.xapk`:

- `!xapktoapk 1` extrae su APK único sin modificar la firma.
- `!xapktoapk 2` fusiona los APK divididos y firma el resultado con una clave nueva.
- `!xapktoapk help` muestra los modos.

El bot no aplica un tope fijo de tamaño: depende del espacio temporal disponible y del tamaño de archivo que acepte WhatsApp. Los XAPK con OBB se deben instalar como XAPK.

Necesita `python3`, Java (`java` y `keytool`) y `apksigner`. Guarda [APKEditor 1.4.9](https://github.com/REAndroid/APKEditor/releases/tag/V1.4.9) en `.bot-data/tools/APKEditor-1.4.9.jar`, o indica su ruta con `APKEDITOR_JAR`. SHA-256 de ese JAR:

```text
a9cd40df818845456be6d696de6110c89edf4b0a0580cb83438ed6b25a366e67
```

</details>

## Instalación

Necesitas **Node.js 22.13 o superior**, `git`, `ffmpeg` y `yt-dlp`.

```bash
git clone https://github.com/waosashley/WaosTest.git mi-bot-admin
cd mi-bot-admin
npm ci
OWNER_PHRASE="una frase secreta" node index.js
```

1. **Vincula WhatsApp.** Escanea el QR de la terminal desde *Dispositivos vinculados*. Si prefieres un código, añade `PAIRING_NUMBER` con tu número y el prefijo del país.
2. **Hazte con el control.** Envía al bot por privado la frase de `OWNER_PHRASE`. La primera persona que la envía queda como dueña principal; desde entonces la frase deja de funcionar. Para dar acceso a más personas, usa [los roles](#roles).
3. **Mételo en un grupo** y hazlo admin para que pueda moderar.

Para dejarlo encendido con [PM2](https://pm2.keymetrics.io/), detén el proceso anterior y ejecuta:

```bash
OWNER_PHRASE="una frase secreta" pm2 start index.js --name ashp-bot
pm2 save
```

`!update` descarga `main` sin crear merges, reinstala dependencias si cambiaron, ejecuta las pruebas y solo entonces reinicia. Espera el bot en `/root/mi-bot-admin` y el proceso con el nombre `ashp-bot`.

## Configuración

Todo se configura con variables de entorno. Las claves son opcionales: sin una de ellas solo fallan las funciones que la usan.

| Variable | Para qué sirve |
| :-- | :-- |
| `OWNER_PHRASE` | Frase secreta para activar a la dueña principal; se ignora cuando ya existe una |
| `PAIRING_NUMBER` | Vincular con código en lugar de QR |
| `STELLARWA_KEY` | Descargas, búsquedas, IA y detector +18 ([Stellarwa](https://api.stellarwa.xyz)) |
| `DEEPSEEK_API_KEY` | `!ia2`, `!pclub`, `!size`, `!autoencuesta`, roleplay y la emoción de `!teto` |
| `FISH_API_KEY` | Voces de `!miku`, `!mita`, `!cappie`, `!gru`, `!minion`, `!ladybug`, `!fernanfloo`, `!mrbeast`, `!sayori`, `!monika`, `!natsuki`, `!yuri`, `!vladimita`, `!natasha`, `!monica`, `!yasuri`, `!saori`, `!vanny`, `!misi`, `!pena`, `!penaandina`, `!luismiguela`, `!papitas`, `!adefesia`, `!pclub audio`, `!loquendo` y `!teto` ([Fish Audio](https://fish.audio)); sin ella `!teto` usa la voz UTAU local y `!loquendo`, una voz de Microsoft. `!fishaudio auto` usa el modelo gratuito y pasa al de pago solo si llega a su tope |
| `JAMMABLE_API_KEY` | `!jam` ([Jammable](https://www.jammable.com/developers/dashboard)). También se puede poner por privado con `!jam clave` |
| `RAWG_API_KEY` | Videojuegos del gacha |
| `LOLHUMAN_KEY` | `!amongus` |
| `BOT_DATA_DIR` | Carpeta del estado; por defecto, `.bot-data/` |
| `BOT_TMP_DIR` | Carpeta temporal, que **se vacía al arrancar** |
| `YTDLP_BIN` | Ruta de `yt-dlp` para `!playaudio` y `!mp4` |
| `YOUTUBE_COOKIES` | Archivo de cookies de YouTube |
| `APKEDITOR_JAR` | Ruta de APKEditor |

El prefijo y el nombre se cambian desde WhatsApp con `!setprefix` y `!setbotname`.

## Roles

| Rol | Qué puede hacer | Cómo se da |
| :-- | :-- | :-- |
| 👑 Dueña principal | Todo, incluidos `!sh`, `!eval`, `!update` y `!setprefix` | `OWNER_PHRASE` |
| 🧪 Tester | Todos los comandos, también los exclusivos de la dueña; no puede gestionar testers | `!tester add @usuario` |
| ⭐ Owner | Lo mismo que la dueña, menos sus comandos exclusivos | `!owner add @usuario` |
| 🛡️ VIP | Los comandos de staff (`!cowners`), sin gestionar roles | `!vip add @usuario` |

Añade un tiempo para que sea temporal (`!vip add @usuario 7d`). Se quitan con `!tester del`, `!owner del` y `!vip del`, y `!staff` muestra quién tiene cada rol. Quien tiene un rol temporal no puede gestionar roles.

> [!WARNING]
> Un tester puede ejecutar comandos en el servidor con `!sh` y `!eval`. Dáselo solo a personas de total confianza.

## Panel web

`!panel` envía a la dueña principal, por privado, un enlace a una página para configurar el bot desde el navegador: ajustes de cada grupo, filtros, baneados, alertas, stickers custom, comandos, The P-Club, horarios, roles y opciones generales. También muestra el estado del bot y sus analíticas.

- El enlace sirve una sola vez y caduca en 10 minutos. Para entrar desde otro navegador, pide otro con `!panel`.
- Se cierra con `!panel stop`, tras 30 minutos sin usarlo o al reiniciar el bot. La dirección cambia cada vez que se abre, y no se abre ningún puerto en el servidor.
- Las analíticas salen del historial de mensajes de texto (los últimos 30 días). Los fallos se cuentan desde el último arranque.
- En «Stickers custom» están los perfiles de todas las personas que usan `!scustom`: la dueña puede ver, editar, crear y borrar sus stickers, y bloquear a quien abuse. Los de antes del editor aparecen en «Sin perfil».
- El editor público de `!scustom` es otro sitio, con otra dirección y otras sesiones. No contiene ninguna función del panel, y cada persona solo accede a sus propios stickers. Hay un máximo de 10 por persona (los owners no tienen límite).
- Al abrir `panel/index.html` como archivo se ve una muestra con datos inventados.

Necesita [`cloudflared`](https://github.com/cloudflare/cloudflared).

> [!WARNING]
> Quien abra el enlace puede cambiar los ajustes del bot. No lo reenvíes.

## Dirección fija

De serie, cada página se abre con un túnel temporal de `cloudflared` y su dirección cambia. Con `!dominio` se sirven directamente desde la VPS, en una dirección fija y gratis de [DuckDNS](https://www.duckdns.org) con HTTPS:

1. Crea un subdominio en DuckDNS y copia tu token.
2. Mándale al bot, por privado, `!dominio <subdominio> <token>`. Solo puede hacerlo la dueña principal.
3. Abre la dirección de prueba que te contesta. Hasta entonces se sigue usando el túnel.

Cada página usa su propio subdominio (`panel.`, `admin.` y `stickers.`). El certificado es de Let's Encrypt y se renueva solo; usarlo implica aceptar sus condiciones. Hace falta el puerto 443 libre y accesible desde fuera, y la IP del servidor queda a la vista. `!dominio off` vuelve al túnel, que también se usa si el dominio falla.

## Administración web para admins

`!administracion` abre una página para que cada admin maneje lo suyo desde el navegador. El bot mira en WhatsApp qué administra quien lo pide:

- **Admin de una comunidad:** ve la comunidad y, dentro, todos sus grupos en los que esté el bot, aunque no sea admin de cada uno.
- **Admin de grupos:** ve solo los grupos en los que es admin.
- **Quien no es admin de nada** no recibe enlace.

Desde ahí se puede expulsar, silenciar, advertir, dar o quitar admin, añadir gente, aceptar solicitudes, abrir y cerrar grupos, cambiar nombre, descripción, foto, enlace y permisos, enviar mensajes firmados y ajustar el bot en cada grupo. Las funciones que gastan saldo o que son de los owners no salen.

Contra la suplantación:

- El enlace llega en el grupo cifrado solo para quien lo pidió, caduca en 10 minutos y deja de servir en cuanto se confirma una página.
- Abrirlo no basta: la página muestra un código que hay que escribir con `!administracion <código>` desde la misma cuenta de WhatsApp. Hasta entonces no enseña ningún dato. Al confirmarla se cierra cualquier otra página de esa persona.
- Antes de cada lectura y de cada cambio se pregunta a WhatsApp si esa cuenta sigue siendo admin. Si WhatsApp no contesta, no se permite.
- Cada acción queda en un registro que ven todos los admins, con el final del número de quien la hizo.
- Los pasos de cada intento salen en el registro de PM2 (`[ADMINISTRACION]`), sin enlaces ni códigos.
- `!administracion salir` cierra la página al momento. También se cierra tras 30 minutos sin uso o a las 3 horas.

> [!WARNING]
> Escribe solo el código que veas en tu propia pantalla. Si escribes uno que te mandó otra persona, le das acceso.

## Escritorio remoto

`!vnc start` abre el escritorio del servidor y envía a la dueña principal, por privado, un enlace para usarlo desde el navegador del móvil. Se cierra con `!vnc stop`, al cabo de una hora o al reiniciar el bot. Cada enlace lleva una clave nueva, y no se abre ningún puerto en el servidor.

Necesita `tigervnc-standalone-server`, `novnc`, `websockify`, `xfce4`, `xauth`, `dbus` y [`cloudflared`](https://github.com/cloudflare/cloudflared).

> [!WARNING]
> Quien tenga el enlace controla el servidor mientras esté abierto. No lo reenvíes.

## YouTube

`!playaudio` prueba en este orden y se queda con lo primero que funcione:

1. La API de Stellarwa.
2. `yt-dlp` sin cookies.
3. `yt-dlp` con cookies, solo si YouTube bloquea la IP del servidor.

`!mp4` prueba antes varios servicios externos y, si fallan, usa el mismo `yt-dlp` con las mismas cookies.

Ambos usan `/opt/yt-dlp-bot/bin/yt-dlp` y, si no existe, el del sistema. Para instalarlo o actualizarlo:

```bash
python3 -m venv /opt/yt-dlp-bot
/opt/yt-dlp-bot/bin/pip install -U "yt-dlp[default,curl-cffi]"
```

Exporta las cookies en formato Netscape, con la sesión iniciada, y guárdalas en `/root/youtube-cookies.txt`. Al renovarlas no hace falta reiniciar.

> [!WARNING]
> Las cookies dan acceso a la cuenta. Usa una secundaria, protege el archivo con `chmod 600` y no lo subas nunca al repositorio.

## Datos y respaldo

| Carpeta | Contenido |
| :-- | :-- |
| `.bot-data/` | Estado activo: ajustes, economía, stickers e historiales |
| `auth_session/` | Sesión de WhatsApp del bot |
| `auth_subbot/` | Sesión del subbot |
| `data/` | Plantillas de los personajes; en instalaciones antiguas, también el estado anterior |

Las tres primeras, y todo el estado antiguo de `data/`, están fuera de Git porque contienen datos de personas. **Para hacer un respaldo, detén el bot** y copia las tres, incluidos los archivos auxiliares de SQLite.

El lienzo (`!lienzo`) guarda solo una copia completa cada madrugada en `.bot-data/lienzo/copias/` y manda una por semana al privado de la dueña. Para usar una recibida por WhatsApp, descomprime el `.tar` dentro de esa carpeta: aparece en la página, en «Copias de seguridad».

<details>
<summary><b>Qué se conserva y cuánto tiempo</b></summary>
<br>

- Los mensajes crudos activos caducan a los 30 días, y el contexto de la IA se limita a 40.000 caracteres.
- Los historiales antiguos se importan por grupo la primera vez que se usan. Los resúmenes y los archivos legados se conservan: la retención de la base activa no los elimina.
- La migración desde `data/` no modifica el original ni copia temporales o plantillas. Si el destino ya existe, se usa tal cual.
- `!playaudio` no guarda canciones; solo la caché técnica en `yt-dlp-cache/`.

</details>

## Desarrollo

Cada archivo de `plugins/` exporta uno o varios comandos, y la lógica compartida está en `lib/`. Para crear uno nuevo:

```js
// plugins/hola.js
module.exports = {
  name: 'hola',
  aliases: ['hi'],
  public: true,
  run: async ({ args, reply }) => reply({ text: `¡Hola, ${args[0] || 'grupo'}!` }),
};
```

```bash
npm test   # no abre WhatsApp ni usa servicios externos
```
