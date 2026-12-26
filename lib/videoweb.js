const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFile } = require('node:child_process');
const sharp = require('sharp');
const U = require('./utils');
const ff = require('./ffmpeg');
const M = require('../panel/video-modelo');
const YouTube = require('./youtube');
const Subs = require('../panel/video-subs');
const SubsFinal = require('./videoweb-subs');
const Fish = require('./fishaudio');
const { construir, leido, aYuv, SEGURO, HDR, FPS } = require('./videoweb-motor');

// Mesa de trabajo de cada persona en el editor de video web: sus archivos, su proyecto y sus resultados.
// Vive en la carpeta temporal del bot (se vacía al arrancar) y se borra sola cuando nadie la usa.
const VIDA_MS = 2 * 60 * 60 * 1000;
const MAX_ARCHIVO = 300 * 1024 * 1024, MAX_PERSONA = 900 * 1024 * 1024, MAX_MEDIOS = 80, MAX_SEGUNDOS = 20 * 60;
const LIBRE_MINIMO = 2 * 1024 ** 3; // el bot necesita disco para lo suyo
const TROZO = 4 * 1024 * 1024;
const LIMITE_MS = 25 * 60 * 1000;

class ErrorVideo extends Error {} // su mensaje se le enseña a la persona

const mesas = new Map(); // quien -> mesa
const id = () => randomBytes(8).toString('hex');
const borrar = f => fs.rmSync(f, { recursive: true, force: true });

/* ---- Cola: el servidor también lleva el bot, así que los trabajos pesados van de uno en uno y con prioridad baja ---- */
function crearCola(aLaVez) {
  const espera = [];
  let activos = 0;
  const seguir = () => {
    while (activos < aLaVez && espera.length) {
      const x = espera.shift();
      activos++;
      x.fn().then(x.ok, x.mal).finally(() => { activos--; seguir(); });
    }
  };
  return {
    poner: (dueno, fn) => new Promise((ok, mal) => { espera.push({ dueno, fn, ok, mal }); seguir(); }),
    delante: dueno => { const i = espera.findIndex(x => x.dueno === dueno); return i < 0 ? 0 : i + activos; },
    quitar: dueno => { for (let i = espera.length - 1; i >= 0; i--) if (espera[i].dueno === dueno) espera.splice(i, 1)[0].mal(new ErrorVideo('cancelado')); },
  };
}
const preparacion = crearCola(2), finales = crearCola(1), musica = crearCola(2);

// dueno.proceso: para poder cancelarlo
async function ffmpeg(args, dueno, alAvanzar) {
  if (dueno.cancelado) throw new ErrorVideo('cancelado');
  let proceso, reloj;
  try {
    await ff.runFFmpeg(args, '-', {
      prioridadBaja: true,
      onProceso: p => { proceso = p; dueno.proceso = p; reloj = setTimeout(() => p.kill('SIGKILL'), LIMITE_MS); if (alAvanzar) p.stdout.on('data', d => { const t = [...String(d).matchAll(/out_time_us=(\d+)/g)].at(-1); if (t) alAvanzar(t[1] / 1e6); }); else p.stdout.resume(); },
    });
  } catch (e) {
    if (dueno.cancelado) throw new ErrorVideo('cancelado');
    throw e;
  } finally { clearTimeout(reloj); if (dueno.proceso === proceso) dueno.proceso = null; }
}

const probar = ruta => new Promise((ok, mal) => {
  execFile('ffprobe', ['-v', 'error', ...SEGURO, '-show_streams', '-show_format', '-of', 'json', ruta], { timeout: 30000, maxBuffer: 4e6 }, (e, sale) => {
    if (e) return mal(new ErrorVideo('ese archivo no es un video, un audio ni una imagen que se pueda usar'));
    const d = JSON.parse(sale), s = d.streams || [], v = s.find(x => x.codec_type === 'video' && !x.disposition?.attached_pic), a = s.find(x => x.codec_type === 'audio');
    const giro = Math.abs(Number(v?.side_data_list?.find(x => x.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0)) % 180 === 90;
    ok({
      dur: Number(d.format?.duration) || Number(v?.duration || a?.duration) || 0, video: !!v, audio: !!a, formato: d.format?.format_name || '',
      ancho: v && (giro ? v.height : v.width), alto: v && (giro ? v.width : v.height), hdr: /^(smpte2084|arib-std-b67)$/.test(v?.color_transfer || ''),
      matriz: v && !(v.color_space && v.color_space !== 'unknown') ? (Math.min(v.width, v.height) >= 720 ? 'bt709' : 'smpte170m') : '',
    });
  });
});

/* ---- Mesas ---- */
function mesa(quien) {
  let m = mesas.get(quien);
  if (!m) {
    const carpeta = path.join(U.TMP_DIR, `videoweb-${id()}`);
    fs.mkdirSync(carpeta, { recursive: true });
    mesas.set(quien, m = { quien, carpeta, medios: {}, subidas: new Map(), proyecto: null, version: 0, final: null, previas: new Map(), bytes: 0, usado: Date.now() });
  }
  m.usado = Date.now();
  return m;
}
function cerrar(quien) {
  const m = mesas.get(quien);
  if (!m) return;
  mesas.delete(quien);
  for (const x of [...Object.values(m.medios), ...m.previas.values(), m.oido, m.final].filter(Boolean)) { x.cancelado = true; x.proceso?.kill('SIGKILL'); preparacion.quitar(x); finales.quitar(x); musica.quitar(x); }
  borrar(m.carpeta);
}
const limpieza = setInterval(() => { for (const [q, m] of mesas) if (Date.now() - m.usado > VIDA_MS && !m.final?.proceso) cerrar(q); }, 5 * 60 * 1000);
limpieza.unref();

function hayLugar(m, bytes) {
  if (bytes > MAX_ARCHIVO) throw new ErrorVideo(`Ese archivo pesa demasiado (máximo ${MAX_ARCHIVO / 1048576} MB).`);
  if (m.bytes + bytes > MAX_PERSONA) throw new ErrorVideo('Tienes demasiados archivos en el proyecto. Quita alguno de «Mis archivos» para subir más.');
  if (Object.keys(m.medios).length >= MAX_MEDIOS) throw new ErrorVideo(`Puedes tener hasta ${MAX_MEDIOS} archivos a la vez.`);
  const { bavail, bsize } = fs.statfsSync(m.carpeta);
  if (bavail * bsize - bytes < LIBRE_MINIMO) throw new ErrorVideo('Al servidor le queda poco espacio. Prueba más tarde.');
}

const titulo = x => String(x || 'Archivo').replace(/[\x00-\x1f<>]/g, '').trim().slice(0, 60) || 'Archivo';
const ficha = (i, x) => ({ id: i, nombre: x.nombre, estado: x.estado, avance: x.avance, error: x.error, tipo: x.tipo, dur: x.dur, ancho: x.ancho, alto: x.alto, audio: x.audio, tira: x.tira, onda: !!x.onda, anim: x.anim, oculto: !!x.oculto });
const fichas = m => Object.entries(m.medios).map(([i, x]) => ficha(i, x));

// Apunta un archivo que ya está en el disco y lo prepara aparte
function agregar(m, ruta, nombre, extra = {}) {
  const i = id(), bytes = fs.statSync(ruta).size, x = m.medios[i] = { nombre: titulo(nombre), estado: 'preparando', avance: 0, ruta, bytes, ...extra };
  m.bytes += bytes;
  x.lista = preparacion.poner(x, () => preparar(m, i, x)).then(() => { x.estado = 'listo'; }, e => {
    if (x.cancelado) return;
    x.estado = 'error';
    x.error = e instanceof ErrorVideo ? e.message : 'no se pudo leer ese archivo';
    if (!(e instanceof ErrorVideo)) console.error('[VIDEOEDITOR] preparar', e.message);
  });
  return i;
}

// Sticker animado: se guarda sin pérdida y con transparencia para el final, y como una lámina con todos sus cuadros para la página.
// Así se repite solo todo el tiempo que esté puesto y se ve igual en los dos sitios.
const ANIM = { fps: 15, cuadros: 90, paginas: 150, lado: 512, lamina: 2560 };
async function prepararAnimado(x, f, foto) {
  const pages = Math.min(foto.pages, ANIM.paginas), alto0 = foto.pageHeight || foto.height;
  const k = Math.min(1, ANIM.lado / Math.max(foto.width, alto0)), w = Math.max(2, Math.round(foto.width * k)), h = Math.max(2, Math.round(alto0 * k));
  const crudo = await sharp(x.ruta, { pages, limitInputPixels: 300e6 }).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  const cuadro = w * h * 4, fin = [];
  let ms = 0;
  for (let j = 0; j < pages; j++) fin.push(ms += foto.delay?.[j] > 10 ? foto.delay[j] : 100);
  const n = Math.min(ANIM.cuadros, Math.max(1, Math.round(ms * ANIM.fps / 1000))), cols = Math.ceil(Math.sqrt(n)), filas = Math.ceil(n / cols);
  const c = Math.min(1, ANIM.lamina / cols / Math.max(w, h)), cw = Math.max(2, Math.floor(w * c)), ch = Math.max(2, Math.floor(h * c));
  const elegidos = Array.from({ length: n }, (_, j) => { const q = fin.findIndex(t => t > j * 1000 / ANIM.fps + 0.5); return crudo.subarray((q < 0 ? pages - 1 : q) * cuadro).subarray(0, cuadro); });
  fs.writeFileSync(f('.raw'), Buffer.concat(elegidos));
  try {
    await ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(ANIM.fps), '-i', f('.raw'), '-filter_complex', `[0:v]split[a][b];[b]scale=${cw}:${ch}:flags=area,tile=${cols}x${filas}:color=black@0[t]`,
      '-map', '[a]', '-c:v', 'png', f('a.mkv'), '-map', '[t]', '-frames:v', '1', '-update', '1', f('l.png')], x);
  } finally { borrar(f('.raw')); }
  await sharp(f('l.png')).webp({ quality: 88 }).toFile(f('.webp'));
  await sharp(elegidos[Math.floor(n / 3)], { raw: { width: w, height: h, channels: 4 } }).resize(160, 160, { fit: 'inside' }).webp().toFile(f('p.webp'));
  borrar(f('l.png')); borrar(x.ruta);
  Object.assign(x, { tipo: 'imagen', ruta: f('a.mkv'), vista: f('.webp'), portada: f('p.webp'), ancho: w, alto: h, audio: false, dur: 0, alfa: true, anim: { n, fps: ANIM.fps, cols, w: cw, h: ch } });
}

async function preparar(m, i, x, soloSonido) {
  const f = s => path.join(m.carpeta, `${i}${s}`);
  const foto = await sharp(x.ruta, { limitInputPixels: 120e6 }).metadata().catch(() => null);
  const animada = foto?.format === 'gif' && foto.pages > 1;
  if (foto?.format === 'webp' && foto.pages > 1) return prepararAnimado(x, f, foto);
  if (foto && !animada) {
    // Se rehace: sale derecha, sin datos de dónde se tomó y de un tamaño razonable
    const { info } = await sharp(x.ruta, { limitInputPixels: 120e6 }).rotate().resize(x.exacta ? undefined : { width: 2160, height: 2160, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 4 }).toFile(f('.png')).then(info => ({ info }));
    if (info.width < 2 || info.height < 2) throw new ErrorVideo('esa imagen es demasiado pequeña');
    borrar(x.ruta);
    const alfa = info.channels === 4 && !(await sharp(f('.png')).stats()).isOpaque;
    Object.assign(x, { tipo: 'imagen', ruta: f('.png'), ancho: info.width, alto: info.height, audio: false, dur: 0, alfa });
    x.vista = x.exacta ? x.ruta : f('.webp');
    if (!x.exacta) await sharp(x.ruta).resize({ width: 1080, height: 1080, fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toFile(x.vista);
    return;
  }
  if (animada) {
    await ffmpeg([...SEGURO, '-i', x.ruta, '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '18', '-t', '60', f('g.mp4')], x);
    borrar(x.ruta);
    x.ruta = f('g.mp4');
  }
  let d = await probar(x.ruta);
  if (!d.dur && (d.video || d.audio)) { // lo que graba el navegador no dice cuánto dura: se vuelve a empaquetar
    await ffmpeg([...SEGURO, '-i', x.ruta, '-map', '0:v:0?', '-map', '0:a:0?', '-c', 'copy', f('r.mkv')], x);
    borrar(x.ruta);
    x.ruta = f('r.mkv');
    d = await probar(x.ruta);
  }
  if (soloSonido) d.video = false;
  if (!d.video && !d.audio) throw new ErrorVideo('ese archivo no tiene imagen ni sonido');
  if (!(d.dur > 0.05)) throw new ErrorVideo('no se pudo saber cuánto dura ese archivo');
  if (d.dur > MAX_SEGUNDOS) throw new ErrorVideo(`dura demasiado (máximo ${MAX_SEGUNDOS / 60} minutos)`);
  if (d.video && (d.ancho > 8192 || d.alto > 8192)) throw new ErrorVideo('ese video es demasiado grande');
  const vista = f(d.video ? 'v.mp4' : 'v.m4a'), avance = t => { x.avance = Math.min(99, Math.round(t / d.dur * 100)); }, comun = ['-progress', 'pipe:1', '-stats_period', '0.5', ...SEGURO];
  if (d.video) {
    // Copia ligera para la página: siempre en un formato que todos los móviles leen, y con saltos rápidos
    const cuantas = Math.min(120, Math.max(4, Math.ceil(d.dur))), cada = d.dur / cuantas;
    await ffmpeg([...comun, '-i', x.ruta, '-filter_complex', `[0:v:0]${[...(d.hdr ? [HDR] : leido(d)), ''].join(',')}fps=${FPS},scale='if(gt(iw,ih),-2,min(480,iw))':'if(gt(iw,ih),min(480,ih),-2)',${aYuv('yuv420p')},split[a][b];[b]fps=1/${cada.toFixed(5)}:round=up:eof_action=pass,scale=-2:80,setsar=1,tile=${cuantas}x1:nb_frames=${cuantas}[t]`,
      '-map', '[a]', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-g', '15', '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-map_metadata', '-1', '-movflags', '+faststart', vista,
      '-map', '[t]', '-frames:v', '1', '-q:v', '5', '-update', '1', f('t.jpg')], x, avance);
    if (fs.existsSync(f('t.jpg'))) x.tira = cuantas;
  } else await ffmpeg([...comun, '-i', x.ruta, '-map', '0:a:0', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-map_metadata', '-1', '-movflags', '+faststart', vista], x, avance);
  if (d.audio) {
    const ancho = Math.min(4000, Math.max(200, Math.round(d.dur * 20)));
    await ffmpeg([...SEGURO, '-i', vista, '-filter_complex', `[0:a:0]aformat=channel_layouts=mono,showwavespic=s=${ancho}x80:colors=white:scale=sqrt`, '-frames:v', '1', '-update', '1', f('o.png')], x).then(() => { x.onda = f('o.png'); }, () => {});
  }
  const v = await probar(vista);
  // La copia puede durar un pelo menos: se usa lo que existe en las dos
  Object.assign(x, { tipo: d.video ? 'video' : 'audio', vista, dur: Math.min(d.dur, v.dur || d.dur), ancho: d.ancho, alto: d.alto, audio: d.audio, hdr: d.hdr, matriz: d.matriz });
  const extra = [vista, f('t.jpg')].reduce((s, r) => s + (fs.existsSync(r) ? fs.statSync(r).size : 0), 0);
  x.bytes += extra; m.bytes += extra;
}

function quitarMedio(m, i) {
  const x = m.medios[i];
  if (!x) return;
  x.cancelado = true;
  x.proceso?.kill('SIGKILL');
  preparacion.quitar(x);
  musica.quitar(x);
  m.bytes -= x.bytes;
  delete m.medios[i];
  for (const f of fs.readdirSync(m.carpeta)) if (f.startsWith(i)) borrar(path.join(m.carpeta, f));
  borrar(x.ruta);
}

/* ---- Canciones y videos de YouTube ---- */
const MAX_YOUTUBE = 15 * 60;
const FORMATO_YT = {
  audio: ['--max-filesize', '80M', '-f', 'ba[ext=m4a]/ba/b'],
  // Hasta 720p por el lado corto: se ve bien en el móvil y no tarda en prepararse
  video: ['--max-filesize', '250M', '-f', 'bv*+ba/b', '-S', 'res:720,vcodec:h264,acodec:aac', '--merge-output-format', 'mp4'],
};
// La miniatura pasa por el bot: así la página no conecta con YouTube
async function miniatura(video) {
  const r = await fetch(`https://i.ytimg.com/vi/${video}/mqdefault.jpg`, { redirect: 'error', signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r?.ok || !/^image\/jpeg/.test(r.headers.get('content-type'))) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length < 300e3 ? b : null;
}
async function buscarYouTube(texto) {
  const entrada = YouTube.entradaYouTube(String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 200), 12);
  if (!entrada || entrada.endsWith(':')) throw new ErrorVideo('Escribe qué buscas o pega un enlace de YouTube.');
  let r;
  try { r = JSON.parse(await YouTube.ytdlpYouTube(['--flat-playlist', '-J', '--', entrada], { timeout: 40000, etiqueta: 'VIDEOEDITOR' })); } catch (e) {
    console.error('[VIDEOEDITOR] buscar en YouTube', e.message);
    throw new ErrorVideo(YouTube.BLOQUEO.test(e.message) ? 'YouTube está bloqueando al bot ahora mismo. Prueba más tarde o elige un archivo de tu teléfono.' : 'No se pudo buscar en YouTube. Prueba otra vez.');
  }
  return (r.entries || [r]).filter(x => /^[\w-]{11}$/.test(x?.id) && x.duration > 0 && x.duration <= MAX_YOUTUBE && !/^is_(live|upcoming)$/.test(x.live_status || ''))
    .slice(0, 10).map(x => ({ id: x.id, titulo: titulo(x.title), autor: titulo(x.channel || x.uploader || 'YouTube'), dur: Math.round(x.duration) }));
}
const fuenteYT = (video, tipo, carpeta) => ['--match-filter', `duration <= ${MAX_YOUTUBE} & !is_live`, ...FORMATO_YT[tipo], '-o', path.join(carpeta, 'bajado.%(ext)s'), '--', `https://www.youtube.com/watch?v=${video}`];
const bajado = carpeta => fs.readdirSync(carpeta).find(q => /^bajado\.\w+$/.test(q) && !q.endsWith('.part'));
// Escuchar una canción antes de elegirla. Se guardan las últimas: si luego se elige, ya está bajada.
const MAX_PREVIAS = 6;
async function previa(m, video) {
  if (!/^[\w-]{11}$/.test(video)) throw new ErrorVideo('Eso no se puede escuchar.');
  let p = m.previas.get(video);
  if (!p) {
    hayLugar(m, 20e6);
    for (const x of m.previas.values()) musica.quitar(x); // las que aún no empezaban ya no interesan
    for (const [k, x] of m.previas) if (m.previas.size >= MAX_PREVIAS && x.ruta) { m.previas.delete(k); m.bytes -= x.bytes; borrar(x.ruta); }
    m.previas.set(video, p = { ruta: '', bytes: 0 });
    const carpeta = path.join(m.carpeta, `trabajo-${id()}`);
    p.lista = musica.poner(p, async () => {
      fs.mkdirSync(carpeta);
      await YouTube.ytdlpYouTube(fuenteYT(video, 'audio', carpeta), { timeout: 90000, etiqueta: 'VIDEOEDITOR' });
      if (p.cancelado) throw new ErrorVideo('cancelado');
      const f = bajado(carpeta);
      if (!f) throw new ErrorVideo('Esa canción es demasiado larga o no se puede bajar.');
      const ruta = path.join(m.carpeta, `previa-${video}${path.extname(f)}`);
      fs.renameSync(path.join(carpeta, f), ruta);
      p.bytes = fs.statSync(ruta).size;
      m.bytes += p.bytes;
      p.ruta = ruta;
    }).catch(e => {
      if (m.previas.get(video) === p) m.previas.delete(video);
      if (e instanceof ErrorVideo) throw e;
      console.error('[VIDEOEDITOR] escuchar de YouTube', e.message);
      throw new ErrorVideo(YouTube.BLOQUEO.test(e.message) ? 'YouTube está bloqueando al bot ahora mismo. Prueba más tarde.' : 'No se pudo escuchar. Prueba con otra versión.');
    }).finally(() => borrar(p.cancelado ? m.carpeta : carpeta));
  }
  await p.lista;
  return p;
}
function bajarYouTube(m, video, nombre, tipo = 'audio') {
  if (!/^[\w-]{11}$/.test(video)) throw new ErrorVideo('Eso no se puede usar.');
  if (!Object.hasOwn(FORMATO_YT, tipo)) tipo = 'audio';
  hayLugar(m, tipo === 'video' ? 150e6 : 20e6);
  const i = id(), x = m.medios[i] = { nombre: titulo(nombre), estado: 'preparando', avance: 0, bytes: 0, ruta: '' }, carpeta = path.join(m.carpeta, `trabajo-${i}`);
  x.lista = musica.poner(x, async () => {
    fs.mkdirSync(carpeta);
    const oida = tipo === 'audio' ? m.previas.get(video) : null;
    await oida?.lista.catch(() => {});
    if (oida?.ruta && fs.existsSync(oida.ruta)) fs.linkSync(oida.ruta, path.join(carpeta, `bajado${path.extname(oida.ruta)}`));
    else await YouTube.ytdlpYouTube(fuenteYT(video, tipo, carpeta), { timeout: tipo === 'video' ? 300000 : 150000, etiqueta: 'VIDEOEDITOR' });
    const f = bajado(carpeta);
    if (m.medios[i] !== x) throw new ErrorVideo('cancelado');
    if (!f) throw new ErrorVideo('es demasiado largo o no se puede bajar');
    x.ruta = path.join(m.carpeta, `subida-${i}`);
    fs.renameSync(path.join(carpeta, f), x.ruta);
    x.bytes = fs.statSync(x.ruta).size;
    m.bytes += x.bytes;
    await preparacion.poner(x, () => preparar(m, i, x, tipo === 'audio'));
  }).then(() => { x.estado = 'listo'; }, e => {
    if (x.cancelado) return;
    x.estado = 'error';
    x.error = e instanceof ErrorVideo ? e.message : YouTube.BLOQUEO.test(e.message) ? 'YouTube está bloqueando al bot ahora mismo. Prueba más tarde o elígela de tu teléfono' : 'no se pudo bajar. Prueba con otra versión';
    if (!(e instanceof ErrorVideo)) console.error('[VIDEOEDITOR] bajar de YouTube', e.message);
  }).finally(() => borrar(carpeta));
  return i;
}

/* ---- Subidas por trozos: si se corta el internet del móvil, solo se repite un trozo ---- */
function empezarSubida(m, nombre, bytes) {
  if (!(Number.isInteger(bytes) && bytes > 0)) throw new ErrorVideo('Ese archivo está vacío.');
  hayLugar(m, bytes);
  if (m.subidas.size > 10) { const [k, s] = m.subidas.entries().next().value; borrar(s.ruta); m.subidas.delete(k); }
  const k = id();
  m.subidas.set(k, { ruta: path.join(m.carpeta, `subida-${k}`), nombre, bytes, van: 0 });
  return k;
}
function seguirSubida(m, k, desde, datos) {
  const s = m.subidas.get(k);
  if (!s) throw new ErrorVideo('Esa subida se cortó. Elige el archivo otra vez.');
  if (desde !== s.van) return { van: s.van }; // trozo repetido: la página sigue desde donde va
  if (s.van + datos.length > s.bytes) throw new ErrorVideo('Ese archivo no llegó bien. Súbelo otra vez.');
  fs.appendFileSync(s.ruta, datos);
  s.van += datos.length;
  if (s.van < s.bytes) return { van: s.van };
  m.subidas.delete(k);
  return { van: s.van, medio: agregar(m, s.ruta, s.nombre) };
}

/* ---- Trabajos que crean un archivo nuevo a partir de un tramo ---- */
function derivar(m, i, que, ini, fin) {
  const o = m.medios[i];
  if (o?.estado !== 'listo' || o.tipo !== 'video') throw new ErrorVideo('Eso solo se puede hacer con un video.');
  ini = Math.max(0, Number(ini) || 0); fin = Math.min(o.dur, Number(fin) || o.dur);
  const dur = fin - ini;
  if (!(dur > 0.1)) throw new ErrorVideo('Ese tramo es demasiado corto.');
  if (dur > 120) throw new ErrorVideo('Para esto el clip puede durar hasta 2 minutos. Divídelo antes.');
  hayLugar(m, 50e6);
  const n = id(), carpeta = path.join(m.carpeta, `trabajo-${n}`), sale = path.join(m.carpeta, `subida-${n}.mp4`), t = { nombre: `${o.nombre} (${que === 'invertir' ? 'al revés' : 'estable'})`.slice(0, 60), estado: 'preparando', avance: 0, oculto: true, bytes: 0, ruta: sale };
  m.medios[n] = t;
  fs.mkdirSync(carpeta);
  const escala = `${[...(o.hdr ? [HDR] : leido(o)), ''].join(',')}fps=${FPS},scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)',setsar=1,${aYuv('yuv420p')}`, cod = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p'];
  const trabajo = async () => {
    const son = path.join(carpeta, 'son.m4a');
    if (que === 'invertir') {
      // De atrás hacia delante y por trozos: dar la vuelta a todo de golpe llenaría la memoria
      const paso = 1.5, partes = Math.ceil(dur / paso - 1e-6), lista = [];
      for (let q = partes - 1; q >= 0; q--) {
        const f = path.join(carpeta, `${q}.ts`), largo = Math.min(paso, dur - q * paso);
        await ffmpeg(['-ss', (ini + q * paso).toFixed(4), '-t', largo.toFixed(4), ...SEGURO, '-i', o.ruta, '-an', '-vf', `${escala},trim=end_frame=${Math.max(1, Math.round(largo * FPS))},reverse`, ...cod, '-bf', '0', '-f', 'mpegts', f], t);
        lista.push(`file '${f}'`);
        t.avance = Math.round((partes - q) / partes * 60);
      }
      fs.writeFileSync(path.join(carpeta, 'l.txt'), lista.join('\n'));
      if (o.audio) await ffmpeg(['-ss', ini.toFixed(4), '-t', dur.toFixed(4), ...SEGURO, '-i', o.ruta, '-vn', '-map', '0:a:0', '-af', 'areverse', '-ar', '44100', '-ac', '2', '-c:a', 'aac', '-b:a', '160k', son], t);
      await ffmpeg(['-f', 'concat', '-safe', '0', '-i', path.join(carpeta, 'l.txt'), ...(o.audio ? ['-i', son] : []), '-map', '0:v', ...(o.audio ? ['-map', '1:a'] : []), '-c', 'copy', sale], t);
    } else {
      const tr = path.join(carpeta, 'mov.trf'), corte = ['-ss', ini.toFixed(4), '-t', dur.toFixed(4), ...SEGURO, '-i', o.ruta];
      await ffmpeg([...corte, '-an', '-vf', `${escala},vidstabdetect=shakiness=6:result=${tr}`, '-f', 'null', '-'], t);
      t.avance = 35;
      await ffmpeg([...corte, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${escala},vidstabtransform=input=${tr}:smoothing=15:optzoom=1`, ...cod, '-c:a', 'aac', '-b:a', '160k', sale], t);
    }
    if (m.medios[n] !== t) throw new ErrorVideo('cancelado');
    t.avance = 70;
    t.bytes = fs.statSync(sale).size; m.bytes += t.bytes;
    await preparar(m, n, t);
  };
  t.lista = preparacion.poner(t, trabajo).then(() => { t.estado = 'listo'; }, e => { if (!t.cancelado) { t.estado = 'error'; t.error = 'no se pudo hacer con ese clip'; console.error('[VIDEOEDITOR]', que, e.message); } }).finally(() => borrar(carpeta));
  return n;
}

// Foto de un momento del video, a su tamaño real
async function congelar(m, i, t) {
  const o = m.medios[i];
  if (o?.estado !== 'listo' || o.tipo !== 'video') throw new ErrorVideo('Eso solo se puede hacer con un video.');
  hayLugar(m, 5e6);
  const f = path.join(m.carpeta, `subida-${id()}.png`), trabajo = {};
  const sacar = s => ffmpeg(['-ss', Math.max(0, s).toFixed(3), ...SEGURO, '-i', o.ruta, '-frames:v', '1', ...(o.hdr ? ['-vf', HDR] : []), '-update', '1', f], trabajo);
  await sacar(Math.min(Number(t) || 0, o.dur - 0.1));
  if (!fs.existsSync(f)) await sacar(o.dur - 0.5);
  if (!fs.existsSync(f)) throw new ErrorVideo('No se pudo sacar esa foto.');
  return agregar(m, f, `${o.nombre} (foto)`, { oculto: true });
}

/* ---- Video final ---- */
const mascaras = carpeta => ({
  // ffmpeg necesita el archivo ya hecho, así que se escribe el dibujo en un PGM a mano
  crear(w, h, forma) {
    const f = path.join(carpeta, `${forma}-${w}x${h}.pgm`);
    if (fs.existsSync(f)) return f;
    const b = Buffer.alloc(w * h), r = forma === 'circulo' ? Math.min(w, h) / 2 : Math.min(w, h) * 0.12;
    const [bx, by] = forma === 'circulo' ? [0, 0] : [w / 2 - r, h / 2 - r];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.max(0, Math.abs(x + 0.5 - w / 2) - bx), dy = Math.max(0, Math.abs(y + 0.5 - h / 2) - by);
      b[y * w + x] = Math.round(255 * Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)));
    }
    fs.writeFileSync(f, Buffer.concat([Buffer.from(`P5\n${w} ${h}\n255\n`), b]));
    return f;
  },
});

const usables = m => Object.fromEntries(Object.entries(m.medios).filter(([, x]) => x.estado === 'listo'));

function exportar(m, proyecto, { corto, tipo, prueba = false }) {
  if (m.final && ['cola', 'haciendo'].includes(m.final.estado)) throw new ErrorVideo('Ya se está haciendo un video. Espera a que termine o cancélalo.');
  const medios = usables(m), p = M.limpiar(proyecto, medios);
  if (!p.clips.length) throw new ErrorVideo('Añade al menos un video o una foto.');
  if (p.clips.length < (proyecto.clips?.length || 0)) throw new ErrorVideo('Hay clips que todavía se están preparando. Espera un momento.');
  if (p.total > M.MAX.segundos) throw new ErrorVideo(`El video puede durar hasta ${M.MAX.segundos / 60} minutos. El tuyo dura ${Math.ceil(p.total / 60)}.`);
  if (!M.CALIDADES.includes(corto)) corto = 720;
  const subs = tipo === 'audio' ? null : Subs.limpiar(proyecto.subs);
  hayLugar(m, 0);
  if (m.final?.ruta) borrar(m.final.ruta);
  const n = id(), carpeta = path.join(m.carpeta, `final-${n}`), t = m.final = { id: n, estado: 'cola', avance: 0, tipo: tipo === 'audio' ? 'audio' : 'video', prueba: !!prueba, enviado: {}, inicio: 0 };
  t.lista = finales.poner(t, async () => {
    fs.mkdirSync(carpeta);
    t.estado = 'haciendo';
    t.inicio = Date.now();
    const sale = path.join(m.carpeta, `final-${n}.${t.tipo === 'audio' ? 'mp3' : 'mp4'}`);
    const letras = subs && await SubsFinal.dibujar({ subs, ...M.medidas(p, medios, corto), total: p.total, salida: path.join(carpeta, 'subs.mkv') }, t);
    if (t.cancelado) throw new ErrorVideo('cancelado');
    const r = construir(p, medios, { corto, tipo: t.tipo, carpeta, salida: sale, mascaras: mascaras(carpeta), subs: letras });
    await ffmpeg(['-progress', 'pipe:1', '-stats_period', '0.5', ...r.args], t, s => { t.avance = Math.min(99, Math.round(s / r.total * 100)); });
    if (m.final !== t) return borrar(sale);
    Object.assign(t, { ruta: sale, bytes: fs.statSync(sale).size, dur: r.total, W: r.W, H: r.H, estado: 'listo', avance: 100 });
  }).catch(e => {
    if (t.cancelado) { t.estado = 'cancelado'; return; }
    t.estado = 'error';
    console.error('[VIDEOEDITOR] exportar', e.message);
  }).finally(() => borrar(carpeta));
  return n;
}
/* ---- Subtítulos automáticos ---- */
const llano = s => s.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
// Las palabras llegan sin signos; se recuperan del texto completo. f: ahí acaba una oración
function conSignos({ texto, palabras }) {
  const l = texto.replace(/<\|[^|]*\|>/g, ' ').split(/\s+/).filter(Boolean); let j = 0;
  return palabras.flatMap(p => {
    let w = p.w;
    for (let k = j; k < Math.min(l.length, j + 6); k++) if (llano(l[k]) && llano(l[k]) === llano(w)) { w = l[k]; j = k + 1; while (l[j] && !llano(l[j])) w += l[j++]; break; }
    const f = /[.!?…]["»)]*$/.test(w), limpia = w.replace(/[.,;:]+$/, '');
    return llano(limpia) || /\p{Extended_Pictographic}/u.test(limpia) ? [{ w: limpia.slice(0, 60), a: +p.a.toFixed(3), b: +p.b.toFixed(3), ...(f && { f: 1 }) }] : [];
  });
}
// que: 'videos' (lo que se oye en ellos), 'sonidos' (voces y música añadidas) o 'todo'. Se escucha el proyecto ya montado: los tiempos son los del video.
function oir(m, proyecto, que, permiso = () => {}) {
  if (m.oido?.estado === 'haciendo') throw new ErrorVideo('Ya estoy escuchando tu video. Espera un momento.');
  const medios = usables(m), p = M.limpiar(proyecto, medios), callar = l => l.map(x => ({ ...x, mudo: true }));
  if (!p.clips.length) throw new ErrorVideo('Añade al menos un video.');
  if (p.total > M.MAX.segundos) throw new ErrorVideo(`Los subtítulos automáticos llegan a ${M.MAX.segundos / 60} minutos.`);
  if (que === 'videos') p.audios = []; else if (que === 'sonidos') { p.clips = callar(p.clips); p.capas = p.capas.map(c => ({ ...c, mudo: true })); }
  if (![...p.clips, ...p.capas, ...p.audios].some(x => medios[x.m]?.audio && !x.mudo && x.vol > 0)) throw new ErrorVideo(que === 'videos' ? 'Tus videos no tienen sonido. Elige escuchar lo que añadiste.' : 'Ahí no hay ningún sonido que escuchar.');
  hayLugar(m, 0);
  permiso(p.total);
  const n = id(), carpeta = path.join(m.carpeta, `oido-${n}`), t = m.oido = { id: n, estado: 'haciendo' };
  t.lista = preparacion.poner(t, async () => {
    fs.mkdirSync(carpeta);
    const mezcla = path.join(carpeta, 'mezcla.mp3'), voz = path.join(carpeta, 'voz.mp3');
    await ffmpeg(construir(p, medios, { corto: 360, tipo: 'audio', carpeta, salida: mezcla }).args, t);
    await ffmpeg(['-i', mezcla, '-ac', '1', '-ar', '16000', '-b:a', '48k', voz], t);
    const palabras = conSignos(await Fish.fishASR(fs.readFileSync(voz)));
    if (!palabras.length) throw new ErrorVideo('No oí a nadie hablar. Prueba a elegir otra cosa que escuchar.');
    Object.assign(t, { estado: 'listo', palabras });
  }).catch(e => {
    t.estado = 'error';
    t.error = e instanceof ErrorVideo ? e.message : /saldo/.test(e.message) ? 'La cuenta de voces del bot no tiene saldo. Avisa a la dueña, o escríbelos tú.' : 'No se pudieron crear los subtítulos. Prueba otra vez.';
    if (!(e instanceof ErrorVideo)) console.error('[VIDEOEDITOR] subtítulos', e.message);
  }).finally(() => borrar(carpeta));
  return n;
}
const verOido = (m, i) => { const t = m.oido; if (!t || t.id !== i) throw new ErrorVideo('Eso ya no está. Vuelve a crear los subtítulos.'); return { estado: t.estado, palabras: t.palabras, error: t.error }; };

function cancelar(m) {
  const t = m.final;
  if (!t || !['cola', 'haciendo'].includes(t.estado)) return;
  t.cancelado = true;
  t.estado = 'cancelado';
  t.proceso?.kill('SIGKILL');
  finales.quitar(t);
}
const verFinal = m => m.final && { id: m.final.id, estado: m.final.estado, avance: m.final.avance, delante: finales.delante(m.final), tipo: m.final.tipo, prueba: m.final.prueba, bytes: m.final.bytes, dur: m.final.dur, W: m.final.W, H: m.final.H, enviado: m.final.enviado, sinVideo: m.final.sinVideo };

module.exports = { conSignos, oir, verOido, ErrorVideo, crearCola, TROZO, MAX_ARCHIVO, mesas, mesa, cerrar, hayLugar, agregar, buscarYouTube, bajarYouTube, previa, miniatura, quitarMedio, fichas, empezarSubida, seguirSubida, derivar, congelar, exportar, cancelar, verFinal, id, probar };
