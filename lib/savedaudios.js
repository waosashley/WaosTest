const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const U = require('./utils');

// Audios guardados por la owner: { [clave de lista]: { nombre, audios: [{ nombre, archivo, mimetype }] } }
const AUDIOS_DIR = path.join(U.DATA_DIR, 'savedaudios');
if (!fs.existsSync(AUDIOS_DIR)) fs.mkdirSync(AUDIOS_DIR, { recursive: true });
const listas = U.loadJSON('savedAudios.json', {});

const clave = (texto) => U.normalizeText(texto).trim().replace(/\s+/g, ' ');

function obtenerLista(nombre) {
  return listas[clave(nombre)] || null;
}

function listasTodas() {
  return Object.values(listas);
}

function existeNombre(lista, nombre) {
  return (obtenerLista(lista)?.audios || []).some(a => clave(a.nombre) === clave(nombre));
}

function nuevoNombreArchivo(mimetype) {
  return crypto.randomUUID() + U.audioExtFromMime(mimetype);
}

function rutaArchivo(archivo) {
  return path.join(AUDIOS_DIR, archivo);
}

// Registra un audio ya descargado en la lista (la creo si no existe) y devuelve su número
function registrar(lista, nombre, archivo, mimetype) {
  const key = clave(lista);
  if (!listas[key]) listas[key] = { nombre: lista.trim(), audios: [] };
  listas[key].audios.push({ nombre: nombre.trim(), archivo, mimetype });
  U.saveJSON('savedAudios.json', listas);
  return listas[key].audios.length;
}

// Busca por número (1, 2, …) o por nombre; si el texto es un número válido, manda el número
function buscarAudio(lista, consulta) {
  const l = obtenerLista(lista);
  if (!l) return null;
  if (/^\d+$/.test(consulta)) {
    const indice = Number(consulta) - 1;
    if (l.audios[indice]) return { audio: l.audios[indice], numero: indice + 1 };
  }
  const indice = l.audios.findIndex(a => clave(a.nombre) === clave(consulta));
  return indice >= 0 ? { audio: l.audios[indice], numero: indice + 1 } : null;
}

function leerArchivo(audio) {
  return fs.readFileSync(rutaArchivo(audio.archivo));
}

module.exports = {
  obtenerLista, listasTodas, existeNombre, nuevoNombreArchivo, rutaArchivo, registrar, buscarAudio, leerArchivo,
};
