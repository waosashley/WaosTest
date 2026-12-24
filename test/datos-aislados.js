// Cargar lib/utils vacía su carpeta temporal: las pruebas nunca deben hacerlo con la .bot-data real,
// porque borrarían archivos del bot en marcha y de otras pruebas (!update usa esa carpeta como TMPDIR).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after } = require('node:test');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-datos-'));
process.env.BOT_DATA_DIR = dir;
delete process.env.BOT_TMP_DIR;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
