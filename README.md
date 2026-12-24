# ASHP Bot

Requiere Node.js 22.13 o superior. `npm test` ejecuta las pruebas locales sin
abrir una sesión de WhatsApp ni usar servicios externos.

## Datos y despliegue

- Por defecto, el estado activo se guarda en `.bot-data/` (ignorado por Git).
  `BOT_DATA_DIR` permite usar un directorio dedicado fuera del checkout.
- Si el destino no existe, el primer arranque copia el estado antiguo de `data/`
  sin modificarlo. No copia temporales ni las plantillas versionadas. Si se
  configura un destino que ya existe, se utiliza tal cual.
- Los historiales antiguos se importan por grupo la primera vez que se usan.
  Los mensajes crudos activos caducan a los 30 días y el contexto de IA se limita
  a 40.000 caracteres. Los resúmenes y los archivos legados se conservan; estos
  últimos son copias históricas y no los elimina la retención de la base activa.
- Para un respaldo coherente, para `ashp-bot` antes de copiar la carpeta de
  estado (incluidos los archivos auxiliares de SQLite). Las sesiones siguen
  en `auth_session/` y `auth_subbot/`, y se respaldan por separado.
- `!update` actualiza `main` sin crear merges, instala con el lockfile si cambió
  un manifiesto, ejecuta las pruebas y solo después pide el reinicio a PM2.

`!playaudio` usa Stellarwa primero y, si falla, usa `yt-dlp` y `ffmpeg` para
descargar audio público de YouTube. La caché técnica de `yt-dlp` se guarda en
`yt-dlp-cache/` dentro de `BOT_DATA_DIR`; no se guardan canciones.
Usa `/opt/yt-dlp-bot/bin/yt-dlp` (o `YTDLP_BIN`) y, si no existe, el del sistema.
Si YouTube bloquea la IP, reintenta con las cookies en formato Netscape de
`/root/youtube-cookies.txt` (o `YOUTUBE_COOKIES`). Usa una cuenta secundaria y
no subas ese archivo al repositorio. Para actualizar `yt-dlp`:
`/opt/yt-dlp-bot/bin/pip install -U "yt-dlp[default,curl-cffi]"`.

## Convertir XAPK

Responde a un documento `.xapk` con `!xapktoapk 1` para extraer su APK único
sin modificar la firma, o con `!xapktoapk 2` para fusionar los APK divididos y
firmar el resultado con una clave nueva. `!xapktoapk help` muestra los modos.
El bot no aplica un tope fijo de tamaño: la conversión depende del espacio
temporal disponible y del tamaño de archivo que acepte WhatsApp. Los XAPK
con OBB se deben instalar como XAPK.

Para habilitar el comando, instala `python3`, Java (`java` y `keytool`) y
`apksigner`. Guarda [APKEditor 1.4.9](https://github.com/REAndroid/APKEditor/releases/tag/V1.4.9)
en `.bot-data/tools/APKEditor-1.4.9.jar` (o en `tools/` dentro de `BOT_DATA_DIR`).
También puedes configurar la ruta con `APKEDITOR_JAR`. SHA-256 de ese JAR:
`a9cd40df818845456be6d696de6110c89edf4b0a0580cb83438ed6b25a366e67`.
