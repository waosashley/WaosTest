// Baileys guarda un archivo message-secret-* por cada mensaje recibido y los conserva 90 días: cientos de miles de archivos.
// Solo sirven para leer votos y ediciones de ese mensaje, así que se borran a los 7 días. El resto de la sesión no se toca.
// Al vincular, WhatsApp manda todo el historial y se crean de golpe cientos de miles con fecha de hoy (el 1-1-2027 llenaron
// el disco y el bot dejó de responder): por eso también hay un máximo por carpeta, y se quedan los más nuevos.
const fs = require('fs');
const path = require('path');

const CARPETAS = ['auth_session', 'auth_subbot'].map(c => path.join(__dirname, '..', c));
const DIA = 24 * 60 * 60e3;
const DIAS = 7;
const MAXIMO = 20000;

async function limpiar(carpeta, ahora = Date.now(), maximo = MAXIMO) {
  let borradas = 0;
  const quedan = [];
  const borrar = async ruta => {
    try { await fs.promises.unlink(ruta); borradas++; }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  };
  let dir;
  try { dir = await fs.promises.opendir(carpeta); }
  catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  for await (const f of dir) {
    if (!f.isFile() || !f.name.startsWith('message-secret-')) continue;
    const ruta = path.join(carpeta, f.name);
    try {
      const fecha = (await fs.promises.stat(ruta)).mtimeMs;
      if (ahora - fecha < DIAS * DIA) quedan.push({ ruta, fecha });
      else await borrar(ruta);
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (quedan.length > maximo) {
    quedan.sort((a, b) => a.fecha - b.fecha);
    for (const { ruta } of quedan.slice(0, quedan.length - maximo)) await borrar(ruta);
  }
  return borradas;
}

async function limpiarTodo() {
  for (const c of CARPETAS) {
    try {
      const n = await limpiar(c);
      if (n) console.log(`[CLAVES] ${path.basename(c)}: ${n} claves de mensajes borradas`);
    } catch (e) { console.error('[CLAVES]', e.message); }
  }
}

// La primera, pasados unos minutos, para no estorbar al conectar
function empezar() {
  setTimeout(limpiarTodo, 5 * 60e3).unref();
  setInterval(limpiarTodo, 60 * 60e3).unref();
}

module.exports = { limpiar, empezar };
