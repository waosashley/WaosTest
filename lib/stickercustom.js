const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const U = require('./utils');
const Nombres = require('./nombres');
const crearComandoGlobo = require('./globo');

// Stickers custom guardados: { cmd: { archivo, interior, maxima, creado, diseno, dueno } }. dueno: perfil del editor (sin él, son de antes).
const CARPETA = path.join(U.DATA_DIR, 'stickercustom');
const REGISTRO = 'stickercustom.json';
const PLANTILLA_BASE = 'plantilla-base.png';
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

// Zona del personaje en la plantilla oficial (a la derecha del globo): ahí van la foto de perfil y el nombre
const ZONA_PERSONAJE = { x: 0.64, y: 0.2, w: 0.34, h: 0.75 };

// Plantilla oficial con la foto de perfil y el nombre de un usuario. No se guarda.
async function personajeDe(sock, jid, sockNombres = sock) {
  let url = null;
  try { url = await sock.profilePictureUrl(jid, 'image'); } catch (e) { url = null; }
  if (!url) throw new Error('Ese usuario no tiene foto de perfil visible (privacidad o sin foto).');
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('No pude descargar la foto de perfil.');
  const foto = Buffer.from(await res.arrayBuffer());

  const nombre = String((await Nombres.obtener(sockNombres, jid)) || U.userNum(jid) || '').normalize('NFKC').slice(0, 14);
  const base = path.join(U.PLANTILLAS_DIR, PLANTILLA_BASE);
  const { width: W, height: H } = await sharp(base).metadata();
  const zx = Math.round(W * ZONA_PERSONAJE.x);
  const zy = Math.round(H * ZONA_PERSONAJE.y);
  const zw = Math.round(W * ZONA_PERSONAJE.w);
  const zh = Math.round(H * ZONA_PERSONAJE.h);
  const alturaNombre = Math.round(zh * 0.2);
  const lado = Math.min(zw, zh - alturaNombre);
  const circulo = Buffer.from(`<svg width="${lado}" height="${lado}" xmlns="http://www.w3.org/2000/svg"><circle cx="${lado / 2}" cy="${lado / 2}" r="${lado / 2}" fill="white"/></svg>`);
  const fotoRedonda = await sharp(foto).resize(lado, lado, { fit: 'cover' }).ensureAlpha()
    .composite([{ input: circulo, blend: 'dest-in' }]).png().toBuffer();
  const cx = zx + Math.round(zw / 2);
  // El nombre usa el mismo render que los textos del globo: emojis a color y tamaño ajustado al bloque
  const capasNombre = await crearComandoGlobo.capasDeTexto(nombre, { x: zx, y: zy, w: zw, h: alturaNombre }, W, H);
  return sharp(base).composite([
    ...capasNombre,
    { input: fotoRedonda, top: zy + alturaNombre, left: cx - Math.round(lado / 2) },
  ]).png().toBuffer();
}

module.exports = { CARPETA, PLANTILLA_BASE, personajeDe, RANURAS, leerRegistro, obtener, buscar, rutaPlantilla, leerImagen, guardarDiseno, eliminar, reasignar };
