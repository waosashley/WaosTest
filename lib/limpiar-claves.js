// Baileys guarda un archivo message-secret-* por cada mensaje recibido y los conserva 90 días: cientos de miles de archivos.
// Solo sirven para leer votos y ediciones de ese mensaje, así que se borran a los 7 días. El resto de la sesión no se toca.
const fs = require('fs');
const path = require('path');

const CARPETAS = ['auth_session', 'auth_subbot'].map(c => path.join(__dirname, '..', c));
const DIA = 24 * 60 * 60e3;
const DIAS = 7;

async function limpiar(carpeta, ahora = Date.now()) {
  let borradas = 0;
  let dir;
  try { dir = await fs.promises.opendir(carpeta); }
  catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  for await (const f of dir) {
    if (!f.isFile() || !f.name.startsWith('message-secret-')) continue;
    const ruta = path.join(carpeta, f.name);
    try {
      if (ahora - (await fs.promises.stat(ruta)).mtimeMs < DIAS * DIA) continue;
      await fs.promises.unlink(ruta);
      borradas++;
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return borradas;
}

async function limpiarTodo() {
  for (const c of CARPETAS) {
    try {
      const n = await limpiar(c);
      if (n) console.log(`[CLAVES] ${path.basename(c)}: ${n} claves de mensajes viejos borradas`);
    } catch (e) { console.error('[CLAVES]', e.message); }
  }
}

// La primera, pasados unos minutos, para no estorbar al conectar
function empezar() {
  setTimeout(limpiarTodo, 5 * 60e3).unref();
  setInterval(limpiarTodo, DIA).unref();
}

module.exports = { limpiar, empezar };
