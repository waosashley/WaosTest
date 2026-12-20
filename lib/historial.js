const fs = require('fs');
const path = require('path');

// Historial de mensajes de texto por grupo, un JSON por línea en data/historial/<grupo>.jsonl
const DIR = path.join(__dirname, '..', 'data', 'historial');
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });

const archivo = groupJid => path.join(DIR, `${groupJid.replace(/[^\w.-]/g, '_')}.jsonl`);

function registrar(groupJid, nombre, texto) {
  fs.appendFileSync(archivo(groupJid), JSON.stringify({ t: Date.now(), n: nombre || 'desconocido', x: texto }) + '\n');
}

function leer(groupJid, grupo) {
  const fp = archivo(groupJid);
  if (!fs.existsSync(fp)) return [];
  return fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean).flatMap((l, orden) => {
    try {
      const m = JSON.parse(l);
      return [{ t: m.t || 0, orden, grupo, linea: `${m.n}: ${m.x}` }];
    } catch { return []; }
  });
}

// fuentes: [{ jid, nombre }]. Mezcla los mensajes por tiempo y devuelve los más recientes que quepan en maxCaracteres, de más antiguo a más reciente
function recientes(fuentes, maxCaracteres) {
  const varios = fuentes.length > 1;
  const todos = fuentes.flatMap(f => leer(f.jid, f.nombre)).sort((a, b) => a.t - b.t || a.orden - b.orden);
  const salida = [];
  let total = 0;
  for (let i = todos.length - 1; i >= 0; i--) {
    const linea = varios ? `[${todos[i].grupo}] ${todos[i].linea}` : todos[i].linea;
    if (total + linea.length + 1 > maxCaracteres) break;
    salida.unshift(linea);
    total += linea.length + 1;
  }
  return salida;
}

module.exports = { registrar, recientes };
