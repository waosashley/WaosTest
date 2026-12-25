const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const sharp = require('sharp');
const SC = require('./stickercustom');
const Perfiles = require('./scustom-perfiles');
const Dibujo = require('./stickerdibujo');
const Globo = require('./globo');
const U = require('./utils');
const { ErrorSitio, json, leerCuerpo, leerJson } = require('./sitio');

// Editor de stickers custom. Lo usan dos sitios separados: el público (cada persona, solo sus stickers) y el panel (la dueña, todos).
// ambito: { perfil } en el público, { admin: true } en el panel. Todo lo que se lee o se cambia pasa por `suyo`.
const MAX_STICKERS = 10;
const MAX_IMAGEN = 8 * 1024 * 1024;
const FORMATOS = ['png', 'jpeg', 'webp'];
const LADO = 1100;
const MAX_TEMPORALES = 8;
const MAX_TEXTO = 500;
const MAX_LETRAS = 11;
const LIMITES = { texto: [90, 60e3], imagen: [25, 10 * 60e3], guardar: [25, 10 * 60e3] }; // [veces, cada cuánto]
const TRABAJOS = 2; // dibujos a la vez: el bot comparte la máquina
const MAX_COLA = 30;

let plugins = new Map();
const temporales = new Map(); // imágenes subidas y sin guardar: id → { de, png, limpia }
const usos = new Map();

const EJEMPLO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" rx="40" fill="#a9e3fa"/><circle cx="200" cy="215" r="130" fill="#ffd08a"/><circle cx="155" cy="195" r="17"/><circle cx="245" cy="195" r="17"/><path d="M135 250q65 60 130 0" fill="none" stroke="#000" stroke-width="15" stroke-linecap="round"/></svg>');

const quienEs = a => (a.admin ? 'admin' : a.perfil);
const normalizar = d => Dibujo.normalizar(d, Globo.FUENTES);

// Sticker al que este ámbito tiene acceso, o null. No distingue "no existe" de "es de otra persona".
function suyo(ambito, cmd) {
  const e = SC.obtener(cmd);
  return e && (ambito.admin || (!!ambito.perfil && e.dueno === ambito.perfil)) ? e : null;
}

function limitar(ambito, tipo) {
  if (ambito.admin) return;
  const clave = `${tipo}:${ambito.perfil}`, [max, ventana] = LIMITES[tipo], ahora = Date.now();
  const recientes = (usos.get(clave) || []).filter(t => ahora - t < ventana);
  if (recientes.length >= max) throw new ErrorSitio('Vas muy rápido. Espera un momento y sigue.');
  usos.set(clave, [...recientes, ahora]);
}

let activos = 0;
const cola = [];
async function porTurnos(fn) {
  if (activos >= TRABAJOS) {
    if (cola.length >= MAX_COLA) throw new ErrorSitio('El bot está muy ocupado. Prueba otra vez en unos segundos.');
    await new Promise(r => cola.push(r));
  } else activos++;
  try { return await fn(); } finally { if (cola.length) cola.shift()(); else activos--; }
}

const libreDe = perfil => { const p = Perfiles.obtener(perfil); return !!p && U.isBotOwner(...p.ids); }; // owners: sin la «s» y sin máximo

function listar(ambito) {
  const comun = { fuentes: Object.entries(Globo.FUENTES).map(([k, f]) => [k, f.nombre]), nuevo: normalizar({}), maxLetras: MAX_LETRAS };
  const ficha = ([cmd, e]) => ({ cmd, diseno: e.diseno ? normalizar(e.diseno) : normalizar({ tipo: 'completa', interior: e.interior }) });
  const todos = Object.entries(SC.leerRegistro());
  if (!ambito.admin) {
    const libre = libreDe(ambito.perfil);
    return { ...comun, nombre: Perfiles.obtener(ambito.perfil).nombre, prefijo: libre ? '' : 's', max: libre ? null : MAX_STICKERS, lista: todos.filter(([, e]) => e.dueno === ambito.perfil).map(ficha) };
  }
  const perfiles = Perfiles.leer();
  return {
    ...comun, prefijo: '', max: null, lista: todos.map(x => ({ ...ficha(x), dueno: Object.hasOwn(perfiles, x[1].dueno || '') ? x[1].dueno : null })),
    perfiles: Object.entries(perfiles).sort((a, b) => String(b[1].ultimo).localeCompare(String(a[1].ultimo)))
      .map(([id, p]) => ({ id, nombre: p.nombre, ids: p.ids.map(j => (j.endsWith('@lid') ? `LID ${U.userNum(j)}` : `+${U.userNum(j)}`)), bloqueado: !!p.bloqueado, ultimo: p.ultimo })),
  };
}

async function subir(ambito, datos) {
  let png, medidas;
  try {
    const opciones = { limitInputPixels: 40e6 };
    const { format, width, height } = await sharp(datos, opciones).metadata();
    if (!FORMATOS.includes(format)) throw new Error('formato');
    if (Math.max(width / height, height / width) > 6) throw new ErrorSitio('Esa imagen es demasiado alargada.');
    // Volver a crear la imagen le quita los datos ocultos (ubicación, cámara…)
    ({ data: png, info: medidas } = await sharp(datos, opciones).rotate().resize(LADO, LADO, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true }));
  } catch (e) {
    if (e instanceof ErrorSitio) throw e;
    throw new ErrorSitio('Esa imagen no se puede leer. Prueba con PNG, JPG o WebP.');
  }
  const de = quienEs(ambito), id = randomBytes(16).toString('hex');
  temporales.set(id, { de, png });
  const suyas = [...temporales].filter(([, t]) => t.de === de);
  for (const [viejo] of suyas.slice(0, -MAX_TEMPORALES)) temporales.delete(viejo);
  return { id, w: medidas.width, h: medidas.height, fondoBlanco: await Dibujo.tieneFondoBlanco(png) };
}

// Imagen original de una ranura: una recién subida (id) o la del sticker que se está editando
function imagenDe(ambito, { id, cmd, ranura }) {
  if (id) {
    const t = typeof id === 'string' ? temporales.get(id) : null;
    if (!t || t.de !== quienEs(ambito)) throw new ErrorSitio('La imagen caducó. Vuelve a subirla.');
    return t.png;
  }
  return cmd && suyo(ambito, cmd) ? SC.leerImagen(cmd, ranura) : null;
}

// Imágenes que usa el diseño. p.imagenes: { ranura: id de una recién subida, true para la guardada }
function imagenesDe(ambito, diseno, p) {
  const usa = { capa: true, globo: diseno.globo?.relleno.tipo === 'imagen', fondo: diseno.fondo?.tipo === 'imagen' };
  const res = {};
  for (const ranura of SC.RANURAS) {
    const v = p.imagenes?.[ranura];
    if (!usa[ranura] || !v) continue;
    const img = imagenDe(ambito, v === true ? { cmd: p.anterior, ranura } : { id: v });
    if (img) res[ranura] = img;
  }
  if (diseno.tipo === 'completa' && !res.capa) throw new ErrorSitio('Sube primero una imagen.');
  return res;
}

// Solo el texto (y el medio de ejemplo) sobre un lienzo transparente: la página pone debajo el resto
async function texto(ambito, p) {
  const diseno = normalizar(p.diseno);
  let W, H;
  if (diseno.tipo === 'completa') ({ width: W, height: H } = await sharp(imagenesDe(ambito, diseno, p).capa).metadata());
  else [W, H] = Dibujo.medidas(diseno);
  const png = await Globo.vistaPrevia(await Dibujo.vacio(W, H), String(p.texto || '').trim().slice(0, MAX_TEXTO), diseno, p.media ? EJEMPLO : null);
  return sharp(png).resize(900, 900, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
}

async function guardar(ambito, p) {
  const cmd = String(p.cmd || '').trim().replace(/^!/, '').normalize('NFC').toLowerCase();
  const anterior = p.anterior || null;
  const e = anterior ? suyo(ambito, anterior) : null;
  if (anterior && !e) throw new ErrorSitio('Ese sticker ya no existe.');
  const dueno = ambito.admin ? (e ? e.dueno : p.perfil) || null : ambito.perfil;
  if (ambito.admin && !e && dueno && !Perfiles.obtener(dueno)) throw new ErrorSitio('Ese perfil ya no existe.');
  const libre = ambito.admin || libreDe(ambito.perfil);
  const comprobar = () => {
    if (!/^\p{L}+$/u.test(cmd) || cmd.length > MAX_LETRAS) throw new ErrorSitio('El nombre solo puede tener letras y ser corto.');
    if (cmd !== anterior) {
      // La «s» delante evita que un sticker le quite el nombre a un comando futuro del bot
      if (!libre && (cmd[0] !== 's' || cmd.length < 2)) throw new ErrorSitio('Escribe un nombre para tu sticker.');
      if (plugins.has(cmd) || SC.obtener(cmd) || Object.hasOwn(Object.prototype, cmd)) throw new ErrorSitio(`!${cmd} ya existe. Elige otro nombre.`);
    }
    if (!e && !libre && Object.values(SC.leerRegistro()).filter(x => x.dueno === ambito.perfil).length >= MAX_STICKERS) throw new ErrorSitio(`Ya tienes ${MAX_STICKERS} stickers. Borra uno para crear otro.`);
    if (!ambito.admin && !Perfiles.activo(ambito.perfil)) throw new ErrorSitio('Tu perfil está bloqueado.');
    if (anterior && !suyo(ambito, anterior)) throw new ErrorSitio('Ese sticker ya no existe.');
  };
  comprobar();
  const diseno = normalizar(p.diseno);
  const imagenes = imagenesDe(ambito, diseno, p);
  const plantilla = await Dibujo.componer(diseno, imagenes);
  comprobar(); // otra persona pudo coger el nombre mientras se dibujaba
  SC.guardarDiseno(cmd, { plantilla, imagenes, diseno, dueno });
  if (anterior && anterior !== cmd) SC.eliminar(anterior);
}

const enviar = (res, tipo, datos) => { res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': datos.length }); res.end(datos); };

// Atiende las rutas /scustom/*; las demás las deja para el sitio que la llama
async function atender({ req, res, pathname, searchParams }, ambito) {
  const ruta = /^\/scustom\/([a-z]+)$/.exec(pathname)?.[1];
  if (!ruta) return;
  if (req.method === 'GET') {
    if (ruta === 'lista') return json(res, 200, listar(ambito));
    if (ruta === 'plantilla') {
      const cmd = searchParams.get('cmd');
      return suyo(ambito, cmd) ? enviar(res, 'image/png', fs.readFileSync(SC.rutaPlantilla(cmd))) : undefined;
    }
    if (ruta === 'imagen') {
      const id = searchParams.get('id');
      const img = imagenDe(ambito, { id, cmd: searchParams.get('cmd'), ranura: searchParams.get('ranura') });
      if (!img) return;
      if (!searchParams.has('limpia')) return enviar(res, 'image/png', img);
      const t = temporales.get(id);
      if (!t) return enviar(res, 'image/png', await porTurnos(() => Dibujo.quitarFondo(img)));
      return enviar(res, 'image/png', await (t.limpia ||= porTurnos(() => Dibujo.quitarFondo(img))));
    }
    return;
  }
  if (req.method !== 'POST') return;
  if (ruta === 'imagen') {
    limitar(ambito, 'imagen');
    const datos = await leerCuerpo(req, MAX_IMAGEN, 'La imagen pesa demasiado (máximo 8 MB).');
    return json(res, 200, await porTurnos(() => subir(ambito, datos)));
  }
  if (ruta === 'texto') {
    limitar(ambito, 'texto');
    const p = await leerJson(req, 20e3);
    return enviar(res, 'image/webp', await porTurnos(() => texto(ambito, p)));
  }
  if (ruta === 'guardar') {
    limitar(ambito, 'guardar');
    const p = await leerJson(req, 20e3);
    await porTurnos(() => guardar(ambito, p));
    return json(res, 200, listar(ambito));
  }
  if (ruta === 'borrar') {
    const { cmd } = await leerJson(req, 1e3);
    if (!suyo(ambito, cmd)) throw new ErrorSitio('Ese sticker ya no existe.');
    SC.eliminar(cmd);
    return json(res, 200, listar(ambito));
  }
  if (ruta === 'bloquear' && ambito.admin) {
    const { perfil, si } = await leerJson(req, 1e3);
    if (!Perfiles.bloquear(perfil, si === true)) throw new ErrorSitio('Ese perfil ya no existe.');
    return json(res, 200, listar(ambito));
  }
}

module.exports = {
  preparar: losPlugins => { plugins = losPlugins; },
  atender,
  // Suelta las imágenes sin guardar del público o del panel, cuando se cierra ese sitio
  olvidar: admin => { for (const [id, t] of temporales) if ((t.de === 'admin') === admin) temporales.delete(id); if (!admin) usos.clear(); },
};
