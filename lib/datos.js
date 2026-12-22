const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const LEGADO = path.join(__dirname, '..', 'data');
const DATA_DIR = path.resolve(process.env.BOT_DATA_DIR || path.join(__dirname, '..', '.bot-data'));
const PLANTILLAS_DIR = path.join(LEGADO, 'img', 'archivos de plantilla');

function iniciarDatos(destino = DATA_DIR, origen = LEGADO) {
  if (fs.existsSync(destino)) return;
  const padre = path.dirname(destino);
  fs.mkdirSync(padre, { recursive: true });
  const temporal = fs.mkdtempSync(path.join(padre, '.bot-data-migracion-'));
  try {
    if (fs.existsSync(origen)) {
      fs.cpSync(origen, temporal, {
        recursive: true,
        filter: ruta => {
          const carpeta = path.relative(origen, ruta).split(path.sep)[0];
          return !['tmp', 'img', 'oruga.mp3'].includes(carpeta) && !fs.lstatSync(ruta).isSymbolicLink();
        },
      });
    }
    fs.renameSync(temporal, destino);
  } finally {
    if (fs.existsSync(temporal)) fs.rmSync(temporal, { recursive: true, force: true });
  }
}

function leerJSON(ruta, defecto) {
  try {
    return JSON.parse(fs.readFileSync(ruta, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return defecto;
    throw new Error(`No se puede leer ${path.basename(ruta)}: ${e.message}`, { cause: e });
  }
}

function guardarJSON(ruta, datos) {
  const temporal = path.join(path.dirname(ruta), `.json-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporal, JSON.stringify(datos, null, 2), { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(temporal, ruta);
  } finally {
    fs.rmSync(temporal, { force: true });
  }
}

module.exports = { DATA_DIR, PLANTILLAS_DIR, iniciarDatos, leerJSON, guardarJSON };
