const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR, iniciarDatos } = require('./datos');

const RETENCION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CONTEXTO = 40000;
const MAX_FILAS_POR_GRUPO = 1000;

function leerLegado(ruta) {
  try { return fs.readFileSync(ruta, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

function crearHistorial(dir, ahora = Date.now) {
  const db = new DatabaseSync(path.join(dir, 'historial.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS grupos (grupo TEXT PRIMARY KEY, resumen TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mensajes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, grupo TEXT NOT NULL, fecha INTEGER NOT NULL,
      nombre TEXT NOT NULL, texto TEXT NOT NULL, resumido INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS historial_grupo ON mensajes(grupo, fecha, id);
    CREATE INDEX IF NOT EXISTS historial_fecha ON mensajes(fecha);
  `);
  const stmt = sql => db.prepare(sql);
  const grupo = stmt('SELECT resumen FROM grupos WHERE grupo = ?');
  const insertarGrupo = stmt('INSERT INTO grupos VALUES (?, ?)');
  const guardarResumen = stmt('UPDATE grupos SET resumen = ? WHERE grupo = ?');
  const agregar = stmt('INSERT INTO mensajes (grupo, fecha, nombre, texto, resumido) VALUES (?, ?, ?, ?, ?)');
  const podar = stmt('DELETE FROM mensajes WHERE fecha < ?');
  const recientesStmt = stmt(`
    SELECT id, fecha, nombre, texto FROM mensajes
    WHERE grupo = ? AND fecha >= ? AND resumido <= ?
    ORDER BY fecha DESC, id DESC LIMIT ?
  `);
  const contar = stmt('SELECT SUM(length(nombre) + length(texto) + 3) AS caracteres FROM mensajes WHERE grupo = ? AND fecha >= ? AND resumido = 0');
  const paraResumen = stmt(`
    SELECT id, nombre, texto FROM mensajes WHERE grupo = ? AND fecha >= ? AND resumido = 0
      AND id < (SELECT MAX(id) FROM mensajes WHERE grupo = ? AND fecha >= ? AND resumido = 0)
    ORDER BY id
  `);
  const marcar = stmt('UPDATE mensajes SET resumido = 1 WHERE grupo = ? AND resumido = 0 AND id <= ?');
  const compactaciones = new Map();
  let ultimaPoda = -Infinity;
  const limite = () => ahora() - RETENCION_MS;

  function transaccion(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { fn(); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function preparar(jid) {
    if (ahora() - ultimaPoda >= 60 * 60 * 1000) {
      podar.run(limite());
      ultimaPoda = ahora();
    }
    const existente = grupo.get(jid);
    if (existente) return existente.resumen;
    const nombre = jid.replace(/[^\w.-]/g, '_');
    const carpeta = path.join(dir, 'historial');
    const resumen = leerLegado(path.join(carpeta, `${nombre}.resumen.txt`)) || '';
    const actual = leerLegado(path.join(carpeta, `${nombre}.jsonl`));
    const completo = leerLegado(path.join(dir, 'historial-completo', `${nombre}.jsonl`));
    const antiguos = new Map();
    for (const linea of (completo || '').split('\n').filter(Boolean)) {
      antiguos.set(linea, (antiguos.get(linea) || 0) + 1);
    }
    const nuevos = (actual || '').split('\n').filter(Boolean);
    for (const linea of nuevos) {
      if (antiguos.has(linea)) antiguos.set(linea, antiguos.get(linea) - 1);
    }
    function importar(linea, resumido) {
      let fila;
      try { fila = JSON.parse(linea); }
      catch { return; } // El lector anterior también omitía líneas incompletas.
      if (fila && Number.isSafeInteger(fila.t) && fila.t >= limite() && typeof fila.x === 'string') {
        agregar.run(jid, fila.t, typeof fila.n === 'string' ? fila.n : 'desconocido', fila.x.slice(0, MAX_CONTEXTO), resumido);
      }
    }
    transaccion(() => {
      insertarGrupo.run(jid, resumen);
      for (const [linea, cantidad] of antiguos) {
        for (let i = 0; i < cantidad; i++) importar(linea, actual === null && !resumen ? 0 : 1);
      }
      for (const linea of nuevos) importar(linea, 0);
    });
    return resumen;
  }

  // Totales desde una fecha para las analíticas del panel. `desfase`: ms que se restan a UTC para los días y horas.
  function estadisticas(desde, desfase, prefijo) {
    const todas = (sql, ...p) => db.prepare(sql).all(...p);
    const [t] = todas("SELECT COUNT(*) AS n, SUM(nombre = 'Bot') AS bot, COUNT(DISTINCT CASE WHEN nombre != 'Bot' THEN nombre END) AS personas, MIN(fecha) AS primero FROM mensajes WHERE fecha >= ?", desde);
    return {
      total: t.n, bot: t.bot || 0, personas: t.personas, primero: t.primero,
      dias: todas('SELECT (fecha - CAST(? AS INTEGER)) / 86400000 AS dia, COUNT(*) AS n FROM mensajes WHERE fecha >= ? GROUP BY dia', desfase, desde),
      horas: todas('SELECT ((fecha - CAST(? AS INTEGER)) / 3600000) % 24 AS hora, COUNT(*) AS n FROM mensajes WHERE fecha >= ? GROUP BY hora', desfase, desde),
      grupos: todas('SELECT grupo, COUNT(*) AS n FROM mensajes WHERE fecha >= ? GROUP BY grupo ORDER BY n DESC', desde),
      comandos: todas("SELECT texto FROM mensajes WHERE fecha >= ? AND nombre != 'Bot' AND substr(texto, 1, ?) = ?", desde, prefijo.length, prefijo).map(m => m.texto),
    };
  }

  // Actividad de un solo grupo: cuántos mensajes, nunca lo que dicen
  function actividadGrupo(jid, desde, desfase) {
    const todas = (sql, ...p) => db.prepare(sql).all(...p);
    return {
      dias: todas('SELECT (fecha - CAST(? AS INTEGER)) / 86400000 AS dia, COUNT(*) AS n FROM mensajes WHERE grupo = ? AND fecha >= ? GROUP BY dia', desfase, jid, desde),
      horas: todas('SELECT ((fecha - CAST(? AS INTEGER)) / 3600000) % 24 AS hora, COUNT(*) AS n FROM mensajes WHERE grupo = ? AND fecha >= ? GROUP BY hora', desfase, jid, desde),
      personas: todas("SELECT nombre, COUNT(*) AS n FROM mensajes WHERE grupo = ? AND fecha >= ? AND nombre != 'Bot' GROUP BY nombre ORDER BY n DESC", jid, desde),
    };
  }

  function registrar(jid, nombre, texto) {
    preparar(jid);
    agregar.run(jid, ahora(), nombre || 'desconocido', texto.slice(0, MAX_CONTEXTO), 0);
  }

  function recientes(fuentes, maxCaracteres, completo = false) {
    const max = Math.min(maxCaracteres, MAX_CONTEXTO);
    if (!(max > 0)) return [];
    const varios = fuentes.length > 1;
    const todos = fuentes.flatMap(({ jid, nombre }) => {
      preparar(jid);
      let total = 0;
      const resultado = [];
      for (const fila of recientesStmt.iterate(jid, limite(), Number(completo), MAX_FILAS_POR_GRUPO)) {
        const linea = `${varios ? `[${nombre}] ` : ''}${fila.nombre}: ${fila.texto}`;
        if (linea.length + 1 > max) continue;
        if (total + linea.length + 1 > max) break;
        total += linea.length + 1;
        resultado.push({ ...fila, linea });
      }
      return resultado;
    });
    todos.sort((a, b) => b.fecha - a.fecha || b.id - a.id);
    const salida = [];
    let total = 0;
    for (const { linea } of todos) {
      if (total + linea.length + 1 > max) break;
      total += linea.length + 1;
      salida.push(linea);
    }
    return salida.reverse();
  }

  function tamanoCrudo(jid) {
    preparar(jid);
    return contar.get(jid, limite()).caracteres || 0;
  }

  async function resumirParte(jid, maxCaracteres, resumir) {
    const anterior = preparar(jid);
    const lineas = [];
    let hasta;
    let suma = 0;
    const corte = limite();
    for (const fila of paraResumen.iterate(jid, corte, jid, corte)) {
      const linea = `${fila.nombre}: ${fila.texto}`;
      lineas.push(linea);
      hasta = fila.id;
      suma += linea.length + 1;
      if (suma >= maxCaracteres) break;
    }
    if (!lineas.length) return false;
    const resumen = await resumir(anterior, lineas.join('\n'));
    transaccion(() => {
      guardarResumen.run(resumen, jid);
      marcar.run(jid, hasta);
    });
    return true;
  }

  async function compactar(jid, maxCaracteres, resumir) {
    if (compactaciones.has(jid)) {
      await compactaciones.get(jid);
      return false;
    }
    const tarea = resumirParte(jid, maxCaracteres, resumir);
    compactaciones.set(jid, tarea);
    try { return await tarea; }
    finally { compactaciones.delete(jid); }
  }
  return { registrar, estadisticas, actividadGrupo, recientes, leerResumen: preparar, tamanoCrudo, compactar, cerrar: () => db.close() };
}

let instancia;
function historial() {
  if (!instancia) {
    iniciarDatos();
    instancia = crearHistorial(DATA_DIR);
  }
  return instancia;
}

module.exports = {
  crearHistorial,
  registrar: (...args) => historial().registrar(...args),
  estadisticas: (...args) => historial().estadisticas(...args),
  actividadGrupo: (...args) => historial().actividadGrupo(...args),
  recientes: (...args) => historial().recientes(...args),
  leerResumen: (...args) => historial().leerResumen(...args),
  tamanoCrudo: (...args) => historial().tamanoCrudo(...args),
  compactar: (...args) => historial().compactar(...args),
};
