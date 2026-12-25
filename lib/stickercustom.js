const fs = require('fs');
const path = require('path');
const U = require('./utils');
const crearComandoGlobo = require('./globo');

// Stickers custom guardados: { cmd: { archivo, interior, maxima, creado, diseno, dueno } }. dueno: perfil del editor (sin él, son de antes).
const CARPETA = path.join(U.DATA_DIR, 'stickercustom');
const REGISTRO = 'stickercustom.json';
const RANURAS = ['capa', 'globo', 'fondo'];
if (!fs.existsSync(CARPETA)) fs.mkdirSync(CARPETA, { recursive: true });

const leerRegistro = () => U.loadJSON(REGISTRO, {});
const guardarRegistro = registro => U.saveJSON(REGISTRO, registro);
const obtener = cmd => { const r = leerRegistro(); return typeof cmd === 'string' && Object.hasOwn(r, cmd) ? r[cmd] : null; };

// Comando dinámico para !cmd registrado (null si no existe); lo usa index.js cuando no hay plugin con ese nombre
function buscar(comando) {
  const entrada = obtener(comando);
  if (!entrada) return null;
  return crearComandoGlobo(comando, entrada.archivo, { carpeta: CARPETA, interior: entrada.interior, maxima: !!(entrada.maxima || entrada.rojo), estilo: entrada.diseno?.estilo });
}

const rutaPlantilla = cmd => path.join(CARPETA, obtener(cmd).archivo);
const rutaImagen = (cmd, ranura) => path.join(CARPETA, `${cmd}.${ranura}.png`);

// Imagen original de una ranura (capa: personaje; globo y fondo: rellenos propios), o null
function leerImagen(cmd, ranura) {
  const e = obtener(cmd);
  if (!e || !RANURAS.includes(ranura)) return null;
  if (fs.existsSync(rutaImagen(cmd, ranura))) return fs.readFileSync(rutaImagen(cmd, ranura));
  // Los creados antes del editor no guardaban la imagen aparte: es la propia plantilla
  return ranura === 'capa' && (!e.diseno || e.diseno.tipo === 'completa') ? fs.readFileSync(rutaPlantilla(cmd)) : null;
}

// Guarda !cmd hecho con el editor. imagenes: originales por ranura, para poder volver a editarlo
function guardarDiseno(cmd, { plantilla, imagenes, diseno, dueno }) {
  const registro = leerRegistro();
  const antes = Object.hasOwn(registro, cmd) ? registro[cmd] : null;
  fs.writeFileSync(path.join(CARPETA, `${cmd}.png`), plantilla);
  for (const r of RANURAS) {
    if (imagenes[r]) fs.writeFileSync(rutaImagen(cmd, r), imagenes[r]);
    else fs.rmSync(rutaImagen(cmd, r), { force: true });
  }
  registro[cmd] = { ...antes, archivo: `${cmd}.png`, interior: diseno.interior, maxima: true, diseno, creado: antes?.creado || new Date().toISOString() };
  if (dueno) registro[cmd].dueno = dueno;
  guardarRegistro(registro);
}

function eliminar(cmd) {
  const e = obtener(cmd);
  if (!e) return false;
  fs.rmSync(path.join(CARPETA, e.archivo), { force: true });
  for (const r of RANURAS) fs.rmSync(rutaImagen(cmd, r), { force: true });
  const registro = leerRegistro();
  delete registro[cmd];
  guardarRegistro(registro);
  return true;
}

function reasignar(de, a) {
  const registro = leerRegistro();
  const suyos = Object.values(registro).filter(e => e.dueno === de);
  for (const e of suyos) e.dueno = a;
  if (suyos.length) guardarRegistro(registro);
}

module.exports = { CARPETA, RANURAS, leerRegistro, obtener, buscar, rutaPlantilla, leerImagen, guardarDiseno, eliminar, reasignar };
