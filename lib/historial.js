const fs = require('fs');
const path = require('path');

// Historial de mensajes de texto por grupo, un JSON por línea en data/historial/<grupo>.jsonl
const DIR = path.join(__dirname, '..', 'data', 'historial');
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });

const archivo = groupJid => path.join(DIR, `${groupJid.replace(/[^\w.-]/g, '_')}.jsonl`);

function registrar(groupJid, nombre, texto, numero) {
  fs.appendFileSync(archivo(groupJid), JSON.stringify({ n: nombre || 'desconocido', u: numero || undefined, x: texto }) + '\n');
}

// Mensajes más recientes que quepan en maxCaracteres, de más antiguo a más reciente
function recientes(groupJid, maxCaracteres) {
  const fp = archivo(groupJid);
  if (!fs.existsSync(fp)) return [];
  const lineas = fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean);
  const salida = [];
  let total = 0;
  for (let i = lineas.length - 1; i >= 0; i--) {
    let mensaje;
    try { mensaje = JSON.parse(lineas[i]); } catch { continue; }
    const linea = `${mensaje.n}${mensaje.u ? ` (@${mensaje.u})` : ''}: ${mensaje.x}`;
    if (total + linea.length + 1 > maxCaracteres) break;
    salida.unshift(linea);
    total += linea.length + 1;
  }
  return salida;
}

module.exports = { registrar, recientes };
