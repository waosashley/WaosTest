const fs = require('fs');
const path = require('path');

// Historial de mensajes de texto por grupo, un JSON por línea en data/historial/<grupo>.jsonl
const DIR = path.join(__dirname, '..', 'data', 'historial');
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });

const archivo = groupJid => path.join(DIR, `${groupJid.replace(/[^\w.-]/g, '_')}.jsonl`);

function registrar(groupJid, nombre, texto) {
  fs.appendFileSync(archivo(groupJid), JSON.stringify({ n: nombre || 'desconocido', x: texto }) + '\n');
}

// Tamaño que ocupa un texto dentro de la query string (salto de línea = %0A, 3 caracteres)
const medirCodificado = s => new URLSearchParams({ s }).toString().length - 2;

// Mensajes más recientes que quepan en presupuesto (caracteres codificados en URL), de más antiguo a más reciente
function recientes(groupJid, presupuesto) {
  const fp = archivo(groupJid);
  if (!fs.existsSync(fp)) return [];
  const lineas = fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean);
  const salida = [];
  let total = 0;
  for (let i = lineas.length - 1; i >= 0; i--) {
    let mensaje;
    try { mensaje = JSON.parse(lineas[i]); } catch { continue; }
    const linea = `${mensaje.n}: ${mensaje.x}`;
    const coste = medirCodificado(linea) + 3;
    if (total + coste > presupuesto) break;
    salida.unshift(linea);
    total += coste;
  }
  return salida;
}

module.exports = { registrar, recientes };
