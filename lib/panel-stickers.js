const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const sharp = require('sharp');
const SC = require('./stickercustom');
const Dibujo = require('./stickerdibujo');
const Globo = require('./globo');
const { ErrorPanel } = require('./panel-datos');

// Editor web de stickers custom: usa el mismo dibujo que los comandos, así que la vista previa es el resultado real.
const FUENTES = Object.keys(Globo.FUENTES);
const NOMBRE = /^\p{L}{1,11}$/u;
const LADO = 1400;
const MAX_CAPAS = 6;
const MAX_TEXTO = 500;

const capas = new Map(); // imágenes subidas y aún sin guardar: id → PNG
const normalizar = d => Dibujo.normalizar(d, FUENTES);
const entradaDe = cmd => { const r = SC.leerRegistro(); return typeof cmd === 'string' && Object.hasOwn(r, cmd) ? r[cmd] : null; };

const EJEMPLO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" rx="40" fill="#a9e3fa"/><circle cx="200" cy="215" r="130" fill="#ffd08a"/><circle cx="155" cy="195" r="17"/><circle cx="245" cy="195" r="17"/><path d="M135 250q65 60 130 0" fill="none" stroke="#000" stroke-width="15" stroke-linecap="round"/></svg>');
const FOTO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#d9b8f5"/><circle cx="200" cy="160" r="75" fill="#fff"/><path d="M50 400c0-100 65-145 150-145s150 45 150 145Z" fill="#fff"/></svg>');

function listar() {
  const registro = SC.leerRegistro();
  return {
    fuentes: FUENTES.map(f => [f, Globo.FUENTES[f].nombre]),
    nuevo: Dibujo.DISENO,
    caliente: { diseno: SC.leerCaliente() || normalizar({ tipo: 'caliente' }), propio: !!SC.leerCaliente() },
    lista: Object.entries(registro).map(([cmd, e]) => ({
      cmd, diseno: e.diseno || normalizar({ tipo: 'completa', interior: e.interior }),
    })),
  };
}

// tipo c: plantilla terminada; l: imagen original
function archivo(tipo, cmd) {
  const e = entradaDe(cmd);
  if (!e) return null;
  const plantilla = path.join(SC.CARPETA, e.archivo);
  const capa = SC.rutaCapa(cmd);
  return tipo === 'l' && fs.existsSync(capa) ? capa : plantilla;
}

async function subir(datos) {
  let png;
  try {
    png = await sharp(datos, { limitInputPixels: 50e6 }).rotate().resize(LADO, LADO, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  } catch { throw new ErrorPanel('Esa imagen no se puede leer. Prueba con PNG, JPG o WebP.'); }
  // Si ya trae globo (la plantilla oficial o un área marcada en rojo), se propone usarla entera
  let conGlobo = false, interior = null;
  const plana = await sharp(png).flatten({ background: '#ffffff' }).png().toBuffer();
  if (await SC.esPlantillaBase(plana)) {
    conGlobo = true;
    interior = await SC.detectarGlobo(SC.leerBase());
  } else {
    const analisis = await SC.analizarPlantilla(plana);
    interior = analisis?.interior || null;
    if (analisis?.origen === 'rojo') { conGlobo = true; png = analisis.png; }
  }
  const id = randomBytes(12).toString('hex');
  capas.set(id, png);
  while (capas.size > MAX_CAPAS) capas.delete(capas.keys().next().value);
  const { width, height } = await sharp(png).metadata();
  return { id, w: width, h: height, conGlobo, interior };
}

// imagen: id de una recién subida, o el comando que se está editando
function imagenDe(diseno, { imagen, anterior }) {
  if (diseno.tipo === 'caliente') return FOTO;
  if (imagen) {
    if (!capas.has(imagen)) throw new ErrorPanel('La imagen caducó. Vuelve a subirla.');
    return capas.get(imagen);
  }
  const ruta = anterior && archivo('l', anterior);
  if (ruta) return fs.readFileSync(ruta);
  if (diseno.tipo === 'completa') throw new ErrorPanel('Sube primero una imagen.');
  return null;
}

const componer = (diseno, imagen) => Dibujo.componer(diseno, { base: SC.leerBase(), imagen, nombre: 'Camila', dibujarTexto: Globo.capasDeTexto });

async function vista(p) {
  const diseno = normalizar(p.diseno);
  const plantilla = await componer(diseno, imagenDe(diseno, p));
  const png = await Globo.vistaPrevia(plantilla, String(p.texto || '').trim().slice(0, MAX_TEXTO), diseno, p.media ? EJEMPLO : null);
  return sharp(png).resize(1000, 1000, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
}

async function guardar(plugins, p) {
  const diseno = normalizar(p.diseno);
  if (diseno.tipo === 'caliente') return SC.guardarCaliente(diseno);
  const cmd = String(p.cmd || '').trim().replace(/^!/, '').normalize('NFC').toLowerCase();
  if (!NOMBRE.test(cmd)) throw new ErrorPanel('El nombre solo puede tener letras, 11 como máximo.');
  const anterior = p.anterior || null;
  if (anterior && !entradaDe(anterior)) throw new ErrorPanel('Ese sticker ya no existe.');
  if (cmd !== anterior && (plugins.has(cmd) || entradaDe(cmd) || Object.hasOwn(Object.prototype, cmd))) throw new ErrorPanel(`!${cmd} ya existe. Elige otro nombre.`);
  const imagen = imagenDe(diseno, p);
  if (!imagen) throw new ErrorPanel('Sube primero una imagen de tu personaje.');
  const plantilla = await componer(diseno, imagen);
  SC.guardarDiseno(cmd, { plantilla, capa: imagen, diseno });
  if (anterior && anterior !== cmd) SC.eliminar(anterior);
}

function borrar({ cmd, caliente }) {
  if (caliente) return SC.guardarCaliente(null);
  if (!entradaDe(cmd) || !SC.eliminar(cmd)) throw new ErrorPanel('Ese sticker ya no existe.');
}

module.exports = { listar, archivo, subir, vista, guardar, borrar, olvidarCapas: () => capas.clear() };
