const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const U = require('./utils');
const crearComandoGlobo = require('./globo');
const NOMBRES = require('./nombres');
const Dibujo = require('./stickerdibujo');

const CARPETA = path.join(U.DATA_DIR, 'stickercustom');
const REGISTRO = 'stickercustom.json';
if (!fs.existsSync(CARPETA)) fs.mkdirSync(CARPETA, { recursive: true });

const leerRegistro = () => U.loadJSON(REGISTRO, {});
const guardarRegistro = registro => U.saveJSON(REGISTRO, registro);

function vecinos(p, W, H) {
  const x = p % W;
  const y = (p - x) / W;
  const res = [];
  if (x > 0) res.push(p - 1);
  if (x < W - 1) res.push(p + 1);
  if (y > 0) res.push(p - W);
  if (y < H - 1) res.push(p + W);
  return res;
}

// Área blanca cerrada del globo, en proporción a la imagen (null si no hay ninguna).
// El blanco conectado al borde es fondo exterior y se descarta.
async function detectarGlobo(buffer) {
  const { data, info } = await sharp(buffer).rotate().resize({ width: 600, height: 600, fit: 'inside' })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const N = W * H;

  const blanco = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    const i = p * channels;
    blanco[p] = data[i] >= 230 && data[i + 1] >= 230 && data[i + 2] >= 230 ? 1 : 0;
  }

  const fuera = new Uint8Array(N);
  const cola = [];
  const marcarFuera = p => {
    if (blanco[p] && !fuera[p]) { fuera[p] = 1; cola.push(p); }
  };
  for (let x = 0; x < W; x++) { marcarFuera(x); marcarFuera((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { marcarFuera(y * W); marcarFuera(y * W + W - 1); }
  while (cola.length) {
    for (const q of vecinos(cola.pop(), W, H)) marcarFuera(q);
  }

  const visto = new Uint8Array(N);
  let mejor = null;
  for (let s = 0; s < N; s++) {
    if (!blanco[s] || fuera[s] || visto[s]) continue;
    const pila = [s];
    visto[s] = 1;
    const c = { n: 0, minX: W, maxX: 0, minY: H, maxY: 0, pix: [] };
    while (pila.length) {
      const p = pila.pop();
      const x = p % W;
      const y = (p - x) / W;
      c.n++;
      c.pix.push(p);
      c.minX = Math.min(c.minX, x); c.maxX = Math.max(c.maxX, x);
      c.minY = Math.min(c.minY, y); c.maxY = Math.max(c.maxY, y);
      for (const q of vecinos(p, W, H)) {
        if (blanco[q] && !fuera[q] && !visto[q]) { visto[q] = 1; pila.push(q); }
      }
    }
    if (!mejor || c.n > mejor.n) mejor = c;
  }
  if (!mejor || mejor.n < N * 0.05) return null;

  // Rectángulo más grande que cabe completo dentro del globo: deja fuera la punta y las esquinas redondeadas
  const mascara = new Uint8Array(N);
  for (const p of mejor.pix) mascara[p] = 1;
  const alturas = new Int32Array(W);
  let rect = { area: 0, x0: 0, x1: -1, y0: 0, y1: -1 };
  for (let y = mejor.minY; y <= mejor.maxY; y++) {
    for (let x = mejor.minX; x <= mejor.maxX; x++) alturas[x] = mascara[y * W + x] ? alturas[x] + 1 : 0;
    const pila = [];
    for (let x = mejor.minX; x <= mejor.maxX + 1; x++) {
      const h = x <= mejor.maxX ? alturas[x] : 0;
      let inicio = x;
      while (pila.length && pila[pila.length - 1].h >= h) {
        const top = pila.pop();
        const area = (x - top.inicio) * top.h;
        if (area > rect.area) rect = { area, x0: top.inicio, x1: x - 1, y0: y - top.h + 1, y1: y };
        inicio = top.inicio;
      }
      pila.push({ h, inicio });
    }
  }
  return {
    x: rect.x0 / W,
    y: rect.y0 / H,
    w: (rect.x1 - rect.x0 + 1) / W,
    h: (rect.y1 - rect.y0 + 1) / H,
  };
}

const esRojo = (data, i) => data[i] >= 180 && data[i + 1] <= 110 && data[i + 2] <= 110;

// Rectángulo rojo dibujado en la plantilla (null si no hay uno). Su borde marca el límite del texto y se borra de la imagen guardada.
async function analizarRojo(buffer) {
  const { data, info } = await sharp(buffer).rotate().flatten({ background: '#ffffff' })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels } = info;
  const N = W * H;

  const rojo = new Uint8Array(N);
  for (let p = 0; p < N; p++) {
    if (esRojo(data, p * channels)) rojo[p] = 1;
  }

  // Manchas rojas conectadas: solo cuenta la que forma un marco, así el rojo del personaje no se confunde con el rectángulo
  const etiqueta = new Int32Array(N);
  let ganador = null;
  let ultimaEtiqueta = 0;
  for (let s = 0; s < N; s++) {
    if (!rojo[s] || etiqueta[s]) continue;
    const id = ++ultimaEtiqueta;
    const pila = [s];
    etiqueta[s] = id;
    let minX = W, maxX = -1, minY = H, maxY = -1;
    while (pila.length) {
      const p = pila.pop();
      const x = p % W;
      const y = (p - x) / W;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx;
          if (rojo[q] && !etiqueta[q]) { etiqueta[q] = id; pila.push(q); }
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w < W * 0.05 || h < H * 0.05) continue;

    // Los cuatro lados del rectángulo deben estar casi todos en rojo de esta mancha
    const fraccion = pts => pts.filter(([x, y]) => etiqueta[y * W + x] === id).length / pts.length;
    const lados = [
      Array.from({ length: w }, (_, k) => [minX + k, minY]),
      Array.from({ length: w }, (_, k) => [minX + k, maxY]),
      Array.from({ length: h }, (_, k) => [minX, minY + k]),
      Array.from({ length: h }, (_, k) => [maxX, minY + k]),
    ];
    if (!lados.every(l => fraccion(l) >= 0.6)) continue;
    if (!ganador || w * h > ganador.w * ganador.h) ganador = { id, minX, maxX, minY, maxY, w, h };
  }
  if (!ganador) return null;
  const { id, minX, maxX, minY, maxY, w, h } = ganador;

  // Se borra el trazo rojo y su borde suavizado (JPEG) en una banda alrededor del rectángulo
  const mitadX = Math.round((minX + maxX) / 2);
  let grosor = 0;
  while (minY + grosor <= maxY && etiqueta[(minY + grosor) * W + mitadX] === id) grosor++;
  const banda = Math.max(6, grosor + 4);
  for (let p = 0; p < N; p++) {
    const x = p % W;
    const y = (p - x) / W;
    const enBanda = x >= minX - banda && x <= maxX + banda && y >= minY - banda && y <= maxY + banda
      && !(x > minX + banda && x < maxX - banda && y > minY + banda && y < maxY - banda);
    if (!enBanda) continue;
    const i = p * channels;
    const r = data[i];
    if (etiqueta[p] === id || (r >= 150 && r - Math.max(data[i + 1], data[i + 2]) >= 20)) {
      data[i] = data[i + 1] = data[i + 2] = 255;
    }
  }
  const png = await sharp(data, { raw: { width: W, height: H, channels } }).png().toBuffer();
  return {
    interior: { x: minX / W, y: minY / H, w: w / W, h: h / H },
    png,
  };
}

// Interior del globo y plantilla lista para guardar: usa el rectángulo rojo si existe; si no, el área blanca
async function analizarPlantilla(buffer) {
  const rojo = await analizarRojo(buffer);
  if (rojo) return { ...rojo, origen: 'rojo' };
  const interior = await detectarGlobo(buffer);
  if (!interior) return null;
  return { interior, png: await sharp(buffer).rotate().png().toBuffer(), origen: 'blanco' };
}

const PLANTILLA_BASE = path.join(U.PLANTILLAS_DIR, 'plantilla-base.png');
const UMBRAL_CONTORNO = 110;
const MINIMO_COINCIDENCIA = 0.8;

const leerBase = () => fs.readFileSync(PLANTILLA_BASE);

// Píxeles oscuros (contorno) de la imagen, reducida a W x H
async function mascaraOscura(buffer, W, H) {
  const { data, info } = await sharp(buffer).rotate().flatten({ background: '#ffffff' })
    .resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const mascara = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const i = p * info.channels;
    mascara[p] = (data[i] + data[i + 1] + data[i + 2]) / 3 < UMBRAL_CONTORNO ? 1 : 0;
  }
  return mascara;
}

// ¿Usa la plantilla base? Compara el contorno del globo en su misma zona; el personaje va fuera del globo
async function esPlantillaBase(buffer) {
  const base = leerBase();
  const { width: W, height: H } = await sharp(base).metadata();
  const referencia = await mascaraOscura(base, W, H);
  let minX = W, maxX = -1, minY = H, maxY = -1;
  for (let p = 0; p < W * H; p++) {
    if (!referencia[p]) continue;
    const x = p % W;
    const y = (p - x) / W;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const actual = await mascaraOscura(buffer, W, H);
  let union = 0;
  let interseccion = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p = y * W + x;
      if (referencia[p] || actual[p]) union++;
      if (referencia[p] && actual[p]) interseccion++;
    }
  }
  return union > 0 && interseccion / union >= MINIMO_COINCIDENCIA;
}

// Guarda una imagen hecha con la plantilla base y registra !cmd (null si no es la plantilla oficial)
async function agregar(cmd, buffer) {
  if (!(await esPlantillaBase(buffer))) return null;
  const interior = await detectarGlobo(leerBase());
  if (!interior) return null;
  const archivo = `${cmd}.png`;
  fs.writeFileSync(path.join(CARPETA, archivo), await sharp(buffer).rotate().png().toBuffer());
  const registro = leerRegistro();
  registro[cmd] = { archivo, interior, maxima: true, creado: new Date().toISOString() };
  guardarRegistro(registro);
  return interior;
}

// Comando dinámico para !cmd registrado (null si no existe); lo usa index.js cuando no hay plugin con ese nombre
function buscar(comando) {
  const entrada = leerRegistro()[comando];
  if (!entrada) return null;
  return crearComandoGlobo(comando, entrada.archivo, { carpeta: CARPETA, interior: entrada.interior, maxima: !!(entrada.maxima || entrada.rojo), estilo: entrada.diseno?.estilo });
}

const rutaCapa = cmd => path.join(CARPETA, `${cmd}.capa.png`);

// Guarda !cmd hecho con el editor web. capa: imagen original, para poder volver a editarlo
function guardarDiseno(cmd, { plantilla, capa, diseno }) {
  const registro = leerRegistro();
  fs.writeFileSync(path.join(CARPETA, `${cmd}.png`), plantilla);
  fs.writeFileSync(rutaCapa(cmd), capa);
  registro[cmd] = { ...registro[cmd], archivo: `${cmd}.png`, interior: diseno.interior, maxima: true, diseno, creado: registro[cmd]?.creado || new Date().toISOString() };
  guardarRegistro(registro);
}

function eliminar(cmd) {
  const registro = leerRegistro();
  if (!Object.hasOwn(registro, cmd)) return false;
  fs.rmSync(path.join(CARPETA, registro[cmd].archivo), { force: true });
  fs.rmSync(rutaCapa(cmd), { force: true });
  delete registro[cmd];
  guardarRegistro(registro);
  return true;
}

// Diseño de !scustom @usuario hecho con el editor web (null = el de siempre)
const CALIENTE = 'stickercustomCaliente.json';
const leerCaliente = () => U.loadJSON(CALIENTE, {}).diseno || null;
const guardarCaliente = diseno => U.saveJSON(CALIENTE, diseno ? { diseno } : {});
function opcionesCaliente() {
  const d = leerCaliente();
  return d ? { interior: d.interior, estilo: d.estilo } : {};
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

  const nombre = String((await NOMBRES.obtener(sockNombres, jid)) || U.userNum(jid) || '').normalize('NFKC').slice(0, 14);
  const base = leerBase();
  const diseno = leerCaliente();
  if (diseno) return Dibujo.componer(diseno, { base, imagen: foto, nombre, dibujarTexto: crearComandoGlobo.capasDeTexto });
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

module.exports = { rutaCapa, guardarDiseno, eliminar, leerCaliente, guardarCaliente, opcionesCaliente, CARPETA, leerRegistro, guardarRegistro, detectarGlobo, analizarPlantilla, leerBase, esPlantillaBase, personajeDe, agregar, buscar };
