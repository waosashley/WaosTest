const U = require('./utils');

// Lista global de números autorizados a usar los comandos del subbot (sin privilegios de dueña)
const ARCHIVO = 'subbotUsers.json';
const ACCIONES = new Set(['add', 'del', 'list', 'lista']);

function esAccionUsuarios(accion) {
  return ACCIONES.has(accion?.toLowerCase());
}

function cargar() {
  return U.loadJSON(ARCHIVO, []);
}

function agregar(numeros) {
  const lista = cargar();
  for (const n of numeros.filter(Boolean)) if (!lista.includes(n)) lista.push(n);
  U.saveJSON(ARCHIVO, lista);
  return lista;
}

function quitar(numeros) {
  const lista = cargar().filter(n => !numeros.includes(n));
  U.saveJSON(ARCHIVO, lista);
  return lista;
}

// Devuelve el número autorizado que coincide con alguno de los identificadores dados, o null
function autorizado(identificadores) {
  const lista = cargar();
  return identificadores.map(j => U.userNum(j)).find(n => n && lista.includes(n)) || null;
}

module.exports = { cargar, agregar, quitar, autorizado, esAccionUsuarios };
