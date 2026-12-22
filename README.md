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
