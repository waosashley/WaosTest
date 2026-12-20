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

const archivoResumen = groupJid => path.join(DIR, `${groupJid.replace(/[^\w.-]/g, '_')}.resumen.txt`);

function leerResumen(groupJid) {
  const fp = archivoResumen(groupJid);
  return fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : '';
}

function textoDe(linea) {
  try {
    const m = JSON.parse(linea);
    return `${m.n}: ${m.x}`;
  } catch { return null; }
}

// Caracteres de texto guardados en crudo (sin contar el resumen)
function tamanoCrudo(groupJid) {
  const fp = archivo(groupJid);
  if (!fs.existsSync(fp)) return 0;
  return fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean).reduce((suma, l) => suma + (textoDe(l)?.length || 0) + 1, 0);
}

// Toma los mensajes más antiguos hasta sumar maxCaracteres, los pasa a resumir(resumenAnterior, texto) y, si el resumen se obtiene, los quita del archivo.
// Nunca quita la última línea, para no vaciar el historial. Devuelve true si compactó.
async function compactar(groupJid, maxCaracteres, resumir) {
  const fp = archivo(groupJid);
  if (!fs.existsSync(fp)) return false;
  const lineas = fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean);
  let suma = 0;
  let n = 0;
  while (n < lineas.length - 1 && suma < maxCaracteres) {
    suma += (textoDe(lineas[n])?.length || 0) + 1;
    n++;
  }
  if (n === 0) return false;
  const viejas = lineas.slice(0, n).map(textoDe).filter(Boolean).join('\n');
  const resumen = await resumir(leerResumen(groupJid), viejas);
  fs.writeFileSync(archivoResumen(groupJid), resumen);
  // Durante la espera pueden llegar mensajes nuevos al final; se vuelve a leer antes de quitar los viejos
  const actuales = fs.readFileSync(fp, 'utf8').split('\n').filter(Boolean);
  fs.writeFileSync(fp, actuales.slice(n).map(l => l + '\n').join(''));
  return true;
}

module.exports = { registrar, recientes, leerResumen, tamanoCrudo, compactar };
