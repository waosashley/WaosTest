// !drama: busca dramas en Dailymotion (en español) y los envía de 2 formas:
//   1 → cada episodio completo como archivo (documento)
//   2 → el bot corta cada episodio en partes pequeñas y las envía como videos
// Soporta enlaces de video (dailymotion.com/video/x…, dai.ly/x…) y playlists.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const mediaLib = require('../lib/media');

const execFileAsync = promisify(execFile);

// Configuración ajustable por variables de entorno
const ALTURA_MAX = Number(process.env.DRAMA_ALTURA || 720);              // resolución máxima
const PARTE_MB = Number(process.env.DRAMA_PARTES_MB || 55);              // peso objetivo de cada parte (modo 2)
const DOC_MAX_MB = Number(process.env.DRAMA_DOCUMENTO_MAX_MB || 550);    // tope para reintentar en 480p (modo 1)
const MAX_EPISODIOS = Number(process.env.DRAMA_MAX_EPISODIOS || 30);     // límite de episodios por solicitud
const ESPERA_ENTRE_ENVIOS = 2000;                                        // pausa entre mensajes para no saturar
const CADUCIDAD_SESION = 15 * 60 * 1000;                                 // la lista de resultados caduca a los 15 min
const YT_DLP = fs.existsSync(path.join(__dirname, '../node_modules/youtube-dl-exec/bin/yt-dlp'))
  ? path.join(__dirname, '../node_modules/youtube-dl-exec/bin/yt-dlp')
  : 'yt-dlp';
const TIMEOUT_INFO = 60 * 1000;

const ES_ENLACE_DM = /(?:https?:\/\/)?(?:www\.)?(?:dailymotion\.com|dai\.ly)\//i;

// Marcadores de idioma en el título y campo oficial de la API (validado: correlaciona con el audio real)
const RE_MARCA_ES = /espa[nñ]ol|castellano|latino|doblado|fandub|sub.*esp|esp.*sub/i;
const RE_MARCA_EN = /\benglish\b|\beng\s*sub\b|ingl[eé]s/i;

function puntosIdioma(video) {
  const titulo = video.title || '';
  let p = 0;
  if (video.language === 'es') p += 3;            // el campo de la API es la señal fuerte
  else if (video.language && video.language !== 'es') p -= 2;
  if (RE_MARCA_ES.test(titulo)) p += 2;
  if (RE_MARCA_EN.test(titulo)) p -= 2;
  return p;
}

function esEspanolConfiable(video) {
  const titulo = video.title || '';
  if (video.language === 'es') return true;                       // marcado español y no contradicho
  return !video.language && RE_MARCA_ES.test(titulo) && !RE_MARCA_EN.test(titulo);
}

function marcaIcono(video) {
  const titulo = typeof video === 'string' ? video : (video.title || '');
  const idioma = typeof video === 'object' ? video.language : null;
  if (idioma === 'es' || RE_MARCA_ES.test(titulo)) return '🇪🇸 ';
  if (idioma === 'en' || RE_MARCA_EN.test(titulo)) return '🇬🇧 ';
  return '';
}

// ── Utilidades ──────────────────────────────────────────────────────────────

function dormir(ms) { return new Promise(r => setTimeout(r, ms)); }

function limpiarNombre(s) {
  return String(s || 'Drama').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Drama';
}

function durTexto(seg) {
  seg = Math.round(Number(seg) || 0);
  const h = Math.floor(seg / 3600), m = Math.floor((seg % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function mbTexto(bytes) { return `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }

// Busca uploads en español equivalentes al título dado (para rescates de enlaces en inglés)
async function varianteEspanol(titulo, excluirId, duracionOriginal) {
  const base = titulo
    .replace(/[\[\(].*?[\]\)]/g, ' ')
    .replace(/\beng\s*subs?\b/gi, ' ')
    .replace(/\bepisodes?\b/gi, ' capitulo ')
    .replace(/\bhighlights?\b|\bpreview\b|\bteaser\b|\btrailer\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!base) return [];
  try {
    const res = await fetch(`https://api.dailymotion.com/videos?${new URLSearchParams({ search: `${base} español`, fields: 'id,title,duration', limit: '12', sort: 'relevance' })}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return [];
    const lista = (await res.json()).list || [];
    const candidatas = lista.filter(v =>
      v.id !== excluirId && esEspanolConfiable(v));
    // Si conocemos la duración del original, primero las cercanas (±15%) y con número igual de episodio
    const numCapOriginal = (base.match(/capitulo\s*(\d+)/i) || [])[1];
    const orden = v => {
      let p = 0;
      if (duracionOriginal && v.duration && Math.abs(v.duration - duracionOriginal) / duracionOriginal < 0.15) p += 2;
      if (numCapOriginal && new RegExp(`capitulo\\s*${numCapOriginal}\\b`, 'i').test(v.title || '')) p += 1;
      return p;
    };
    return candidatas.sort((a, b) => orden(b) - orden(a)).slice(0, 3);
  } catch (e) { return [];
  }
}

// Detecta si un video enlazado conviene reemplazarlo por su versión en español
function necesitaEspanol(titulo, idiomaApi) {
  if (idiomaApi && idiomaApi !== 'es') return true;   // incluido el caso claro: language=en
  return RE_MARCA_EN.test(titulo) && !RE_MARCA_ES.test(titulo);
}

async function infoDeIdDM(id) {
  try {
    const res = await fetch(`https://api.dailymotion.com/video/${id}?fields=language`, { signal: AbortSignal.timeout(10000) });
    const j = await res.json();
    return j.language || null;
  } catch (e) { return null; }
}

// Descarga propia de !drama con escalera de calidades (720 → 480 → 360):
// los capítulos largos pasan de 600 MiB en 720p, y Dailymotion a veces da 403 transitorios
// (otra petición suele salir bien); se reintenta bajando la altura.
async function bajarEpisodio(url, { capMB = null } = {}) {
  const dir = fs.mkdtempSync(path.join(U.TMP_DIR, 'drama-'));
  const intentar = async h => {
    const args = [
      '--no-warnings', '--no-playlist',
      ...(capMB ? ['--max-filesize', `${capMB}M`] : []),
      '-f', `bv*[height<=${h}]+ba/b[height<=${h}]/bv*+ba/b`,
      '--merge-output-format', 'mp4',
      '-o', path.join(dir, 'ep.%(ext)s'),
      url,
    ];
    try {
      await mediaLib.correrYtdlp(args, 25 * 60 * 1000);
    } catch (e) {
      // 403 transitorio del manifiesto: probamos otra vez con cabeceras nuevas
      if (!/403|no video formats|impersonat/i.test(String(e.message))) throw e;
      return null;
    }
    return fs.readdirSync(dir).map(f => path.join(dir, f)).find(f => fs.statSync(f).isFile()) || null;
  };
  try {
    let ruta = null;
    for (const h of [ALTURA_MAX, 480, 360]) {
      ruta = await intentar(h);
      if (ruta) break;
    }
    if (!ruta) throw new Error('No pude descargar el episodio en ninguna calidad (revisa el enlace).');
    return { dir, ruta, bytes: fs.statSync(ruta).size, liberar: () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } };
  } catch (e) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e2) {}
    throw e;
  }
}

// Nombre de una playlist de Dailymotion vía su API pública (yt-dlp plano no lo trae)
async function nombrePlaylistDeEnlace(url) {
  const m = /playlist\/([\w]+)/i.exec(url);
  if (!m) return null;
  try {
    const res = await fetch(`https://api.dailymotion.com/playlist/${m[1]}?fields=name`, { signal: AbortSignal.timeout(15000) });
    const j = await res.json();
    return j.name || null;
  } catch (e) { return null; }
}

// Información del video o playlist con yt-dlp (sin descargar nada). Respaldo: binario del sistema
async function infoDeEnlace(url) {
  const args = ['--no-warnings', '--flat-playlist', '--dump-single-json', '--skip-download', url];
  const opts = { timeout: TIMEOUT_INFO, maxBuffer: 20 * 1024 * 1024 };
  let stdout;
  try {
    ({ stdout } = await execFileAsync(YT_DLP, args, opts));
  } catch (e) {
    if (YT_DLP === 'yt-dlp') throw e;
    ({ stdout } = await execFileAsync('yt-dlp', args, opts));
  }
  const info = JSON.parse(stdout);
  const titulo = limpiarNombre(info.title || info.playlist_title || (await nombrePlaylistDeEnlace(url)) || 'Drama');
  if (info._type === 'playlist' && Array.isArray(info.entries)) {
    // Las entradas "planas" traen id (y a veces url); armamos el enlace de cada episodio
    const eps = info.entries
      .map(e => e.url || (e.id ? `https://www.dailymotion.com/video/${e.id}` : null))
      .filter(Boolean)
      .slice(0, MAX_EPISODIOS);
    return { playlist: true, titulo, eps, duraciones: info.entries.map(e => e.duration) };
  }
  return { playlist: false, titulo, eps: [url], duraciones: [info.duration] };
}

// Búsqueda en la API pública de Dailymotion filtrando español; si no hay nada, reintenta sin filtro
async function buscar(consulta) {
  const base = 'https://api.dailymotion.com/videos';
  const campos = 'id,title,duration,language';
  const params = (extras) => ({
    search: consulta, fields: campos, limit: '6', sort: 'relevance', ...extras,
  });
  const pedir = async extras => {
    const qs = new URLSearchParams(params(extras)).toString();
    const res = await fetch(`${base}?${qs}`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Dailymotion respondió ${res.status}`);
    const lista = (await res.json()).list || [];
    // Los videos en español suben al principio (empate estable: se conserva el orden de relevancia)
    return lista
      .map((v, i) => ({ v, i, p: puntosIdioma(v) }))
      .sort((a, b) => b.p - a.p || a.i - b.i)
      .map(x => x.v);
  };
  try {
    const lista = await pedir({ languages: 'es' });
    if (lista.length) return { lista, filtrado: true };
  } catch (e) { /* seguimos con la búsqueda sin filtro */ }
  const lista = await pedir({});
  return { lista, filtrado: false };
}

const FFPROBE = ff.FFMPEG ? ff.FFMPEG.replace(/ffmpeg$/, 'ffprobe') : 'ffprobe';

// Duración y bitrate medio con ffprobe
async function sondear(ruta) {
  const { stdout } = await execFileAsync(FFPROBE, [
    '-v', 'quiet', '-print_format', 'json', '-show_format', ruta,
  ], { timeout: 30 * 1000, maxBuffer: 1024 * 1024 });
  const fmt = JSON.parse(stdout).format || {};
  return {
    duracion: Number(fmt.duration) || 0,
    // bitrate en bytes/segundo (si no viene, estimamos 1.4 Mbps típico de 720p)
    bytesPorSegundo: (Number(fmt.bit_rate) || 1_400_000) / 8,
  };
}

// Cada cuántos segundos cortar para que cada parte pese ≈ PARTE_MB
function segundosPorParte(sonda) {
  if (!sonda.duracion || !sonda.bytesPorSegundo) return 600;
  const ideal = (PARTE_MB * 1024 * 1024) / sonda.bytesPorSegundo;
  return Math.min(Math.max(Math.round(ideal / 30) * 30, 90), 1800);
}

// Envía un archivo grande como documento leyéndolo desde disco (sin cargar todo en RAM)
async function enviarDocumento(sock, groupJid, msg, ruta, nombre, caption) {
  return sock.sendMessage(groupJid, {
    document: { url: ruta },
    mimetype: 'video/mp4',
    fileName: nombre,
    caption,
  }, { quoted: msg });
}

// Reintenta codificando en 480p cuando el archivo queda muy grande
async function versionLigera(entrada, salida, sonda, onEstado) {
  if (!(sonda.bytesPorSegundo > 0) || sonda.duracion * sonda.bytesPorSegundo <= DOC_MAX_MB * 1024 * 1024) return null;
  await onEstado(`⚖️ El archivo pesa más de ${DOC_MAX_MB} MB. Lo preparo en 480p (tarda un poco)...`);
  await ff.runFFmpeg([
    '-i', entrada, '-vf', 'scale=-2:480', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', salida,
  ], '-', { prioridadBaja: true, timeout: 90 * 60 * 1000 });
  return fs.existsSync(salida) && fs.statSync(salida).size > 0 ? salida : null;
}

// Corta el video en partes con copia de streams (rápido, sin recodificar)
async function segmentar(entrada, prefijoSalida, trozoSegundos) {
  const patron = path.join(prefijoSalida, 'parte_%03d.mp4');
  await ff.runFFmpeg([
    '-i', entrada, '-map', '0', '-c', 'copy',
    '-f', 'segment', '-segment_time', String(trozoSegundos), '-reset_timestamps', '1',
    patron,
  ], '-', { prioridadBaja: true, timeout: 90 * 60 * 1000 });
  return fs.readdirSync(prefijoSalida).filter(f => f.startsWith('parte_')).sort()
    .map(f => path.join(prefijoSalida, f)).filter(f => fs.statSync(f).size > 0);
}

// ── Sesiones pendientes (una por chat) ──────────────────────────────────────
// estado: { fase: 'elegir'|'modo'|'ocupado', resultados?, seleccion?, titulo?, eps?, duraciones?, creada }
const sesiones = new Map();

function sesionDe(chatJid) {
  const s = sesiones.get(chatJid);
  if (s && Date.now() - s.creada > CADUCIDAD_SESION) { sesiones.delete(chatJid); return null; }
  return s || null;
}

function nuevoTrabajo(chatJid, extra = {}) {
  const s = { fase: 'ocupado', creada: Date.now(), ...extra };
  sesiones.set(chatJid, s);
  return s;
}

function fijarModo(chatJid, extra = {}) {
  const s = { fase: 'modo', creada: Date.now(), ...extra };
  sesiones.set(chatJid, s);
  return s;
}

const MENSAJE_MODOS = (titulo, nEps, duracion) =>
  `📺 *${titulo}* (${nEps === 1 ? durTexto(duracion) : `${nEps} episodios`})\n\n` +
  '¿Cómo te lo envío? (este número ya no cambia el video)\n' +
  '*1* → 📁 Drama completo en archivo (mejor calidad, puede pesar mucho)\n' +
  `*2* → 🎞️ En partes de ~${PARTE_MB} MB enviadas como videos\n\n` +
  'Responde *!drama 1* o *!drama 2*. Escribe *!drama off* para cancelar.';

const AYUDA =
  '📼 *!drama*: dramas de Dailymotion en español\n\n' +
  '• *!drama <texto>* → busca dramas en español y te da una lista para elegir\n' +
  '• *!drama <enlace>* → usa ese video o playlist directamente\n\n' +
  'Después eliges el modo de envío:\n' +
  '*1* → 📁 archivos completos · *2* → 🎞️ dividido en partes de video';

// ── Trabajos de fondo ───────────────────────────────────────────────────────

let ocupadoGlobal = false;

// Modo 1: cada episodio como documento
async function trabajoCompleto(ctx, trabajo) {
  const { sock, msg, groupJid, reply } = ctx;
  const { titulo, eps } = trabajo;
  const total = eps.length;
  for (let i = 0; i < total; i++) {
    const rotulo = total > 1 ? `Episodio ${i + 1}/${total} · ` : '';
    await reply({ text: `⬇️ Descargando ${rotulo}*${titulo}*...` });
    const temp = await bajarEpisodio(eps[i], { capMB: 600 });
    try {
      let ruta = temp.ruta, avisoExtra = '';
      if (temp.bytes > DOC_MAX_MB * 1024 * 1024) {
        const ligero = await versionLigera(temp.ruta, temp.ruta.replace(/\.mp4$/, '_480p.mp4'), await sondear(temp.ruta),
          estado => reply({ text: estado }));
        if (ligero) { ruta = ligero; avisoExtra = ' (480p, versión ligera)'; }
      }
      await enviarDocumento(sock, groupJid, msg, ruta, `${titulo}${total > 1 ? ` — Ep ${i + 1}` : ''}.mp4`,
        `📁 *${titulo}*${total > 1 ? ` — Episodio ${i + 1}/${total}` : ''}${avisoExtra}`);
      await dormir(ESPERA_ENTRE_ENVIOS);
    } finally {
      temp.liberar();
    }
  }
  await reply({ text: '✅ Listo. Así quedó entregado el drama completo.' });
}

// Modo 2: segmenta cada episodio y envía las partes como videos
async function trabajoSegmentado(ctx, trabajo) {
  const { sock, msg, groupJid, reply } = ctx;
  const { titulo, eps } = trabajo;
  const total = eps.length;
  const dir = fs.mkdtempSync(path.join(U.TMP_DIR, 'drama-'));
  try {
    for (let i = 0; i < total; i++) {
      const rotulo = total > 1 ? `Episodio ${i + 1}/${total} · ` : '';
      await reply({ text: `⬇️ Descargando ${rotulo}*${titulo}*...` });
      const temp = await bajarEpisodio(eps[i], {});
      try {
        const sonda = await sondear(temp.ruta);
        const trozo = segundosPorParte(sonda);
        const sub = path.join(dir, `${i}`);
        fs.mkdirSync(sub, { recursive: true });
        await reply({ text: `✂️ Dividiendo en partes de ~${Math.round(trozo / 60)} min...` });
        const partes = await segmentar(temp.ruta, sub, trozo);
        if (!partes.length) throw new Error('No se pudo dividir el video.');
        const ejEtiqueta = total > 1 ? `Episodio ${i + 1}/${total} — ` : '';
        for (let p = 0; p < partes.length; p++) {
          const video = fs.readFileSync(partes[p]);
          await sock.sendMessage(groupJid, {
            video,
            mimetype: 'video/mp4',
            caption: `🎞️ *${titulo}*\n${ejEtiqueta}Parte ${p + 1}/${partes.length}`,
          }, { quoted: msg });
          await dormir(ESPERA_ENTRE_ENVIOS);
        }
      } finally {
        temp.liberar();
      }
    }
    await reply({ text: '✅ Listo, terminé de enviar todas las partes.' });
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
}

// ── Comando ─────────────────────────────────────────────────────────────────

module.exports = {
  name: 'drama',
  segundoPlano: true,
  run: async (ctx) => {
    const { groupJid, senderJid, senderPn, args, reply } = ctx;
    const chatJid = groupJid;
    const arg = args.join(' ').trim();

    if (!arg) return reply({ text: AYUDA });

    if (/^(off|cancelar)$/i.test(arg)) {
      sesiones.delete(chatJid);
      return reply({ text: '👌 Cancelado. Usa *!drama <texto o enlace>* cuando quieras.' });
    }

    // Estado de sesión (una sola declaración, arriba de todas las ramas)
    const s = sesionDe(chatJid);

    // Versión en español de un video marcado como inglés (opción A)
    if (s && s.fase === 'modo' && /^a$/i.test(arg) && Array.isArray(s.alternativas) && s.alternativas.length) {
      const alt = s.alternativas[0];
      const nuevoTitulo = limpiarNombre(alt.title);
      fijarModo(chatJid, { titulo: nuevoTitulo, eps: [`https://www.dailymotion.com/video/${alt.id}`], duraciones: [alt.duration] });
      return reply({ text: `🔁 Usando la versión en español:
${MENSAJE_MODOS(nuevoTitulo, 1, alt.duration)}` });
    }

    // Respuesta numérica dentro de una sesión
    if (s && /^[1-9]$/.test(arg)) {
      if (s.fase === 'elegir') {
        const elegido = s.resultados[Number(arg) - 1];
        if (!elegido) return reply({ text: `❌ No hay opción ${arg}. Responde con un número del 1 al ${s.resultados.length} o *!drama off*.` });
        fijarModo(chatJid, { titulo: elegido.titulo, eps: elegido.eps, duraciones: elegido.duraciones });
        return reply({ text: MENSAJE_MODOS(elegido.titulo, elegido.eps.length, elegido.duracion) });
      }
      if (s.fase === 'modo') {
        const modo = arg === '1' ? 'completo' : arg === '2' ? 'segmentado' : null;
        if (!modo) return reply({ text: '❌ Responde *1* (📁 archivo completo), *2* (🎞️ en partes) o *!drama off*.' });
        if (ocupadoGlobal) return reply({ text: '⏳ Ya hay una descarga de !drama en curso. Espera a que termine.' });
        ocupadoGlobal = true;
        const trabajo = { ...s };
        nuevoTrabajo(chatJid, { ultimoModo: modo });
        const fn = modo === 'completo' ? trabajoCompleto : trabajoSegmentado;
        try {
          await fn(ctx, trabajo);
        } catch (e) {
          console.error('[DRAMA]', e.message);
          await reply({ text: `❌ Falló el envío del drama: ${String(e.message || e).slice(0, 180)}` });
        } finally {
          ocupadoGlobal = false;
        }
        return;
      }
      if (s.fase === 'ocupado') {
        return reply({ text: '⏳ Sigo trabajando en tu drama anterior. Te aviso cuando termine; si quieres otra cosa escribe *!drama off*.' });
      }
    }

    // Enlace directo de Dailymotion
    if (ES_ENLACE_DM.test(arg)) {
      try {
        await reply({ text: '🔍 Leyendo el enlace de Dailymotion...' });
        const info = await infoDeEnlace(arg.startsWith('http') ? arg : `https://${arg}`);
        if (!info.eps.length) return reply({ text: '❌ La playlist está vacía o no pude leer sus episodios.' });
        let nota = '';
        if (info.eps.length >= MAX_EPISODIOS) nota = `\n_(.limitado a ${MAX_EPISODIOS} episodios)_`;
        // Un solo video: si parece inglés, buscamos su gemelo en español antes de descargar
        if (info.eps.length === 1) {
          const idDM = (info.eps[0].match(/video\/([\w]+)/) || [])[1];
          const idioma = await infoDeIdDM(idDM);
          if (necesitaEspanol(info.titulo, idioma)) {
            const alternativas = await varianteEspanol(info.titulo, idDM, info.duraciones?.[0]);
            if (alternativas.length) {
              fijarModo(chatJid, { titulo: info.titulo, eps: info.eps, duraciones: info.duraciones, alternativas });
              return reply({ text: MENSAJE_MODOS(info.titulo, info.eps.length, info.duraciones?.[0]) + nota +
                `\n\n🇬🇧 Ese video parece estar en inglés. Responde *!drama A* para usar la versión en español:\n` +
                alternativas.map(a => `• ${marcaIcono(a)}${limpiarNombre(a.title)} _(${durTexto(a.duration)})_`).join('\n') });
            }
          }
        }
        fijarModo(chatJid, { titulo: info.titulo, eps: info.eps, duraciones: info.duraciones });
        return reply({ text: MENSAJE_MODOS(info.titulo, info.eps.length, info.duraciones?.[0]) + nota });
      } catch (e) {
        return reply({ text: `❌ No pude leer ese enlace de Dailymotion: ${String(e.message || e).slice(0, 160)}` });
      }
    }

    // Búsqueda por texto
    await reply({ text: `🔎 Buscando *“${arg}”* en Dailymotion (en español)...` });
    let resultadoBusqueda;
    try {
      resultadoBusqueda = await buscar(arg);
    } catch (e) {
      return reply({ text: `❌ La búsqueda falló: ${String(e.message || e).slice(0, 160)}` });
    }
    if (!resultadoBusqueda.lista.length) {
      return reply({ text: '❌ No encontré nada. Prueba con otro nombre o pega un enlace directo.' });
    }
    const resultados = resultadoBusqueda.lista.map(v => ({
      titulo: limpiarNombre(v.title),
      duracion: v.duration,
      icono: marcaIcono(v),
      eps: [`https://www.dailymotion.com/video/${v.id}`],
      duraciones: [v.duration],
    }));
    sesiones.set(chatJid, { fase: 'elegir', resultados, creada: Date.now() });
    const lista = resultados
      .map((r, i) => `*${i + 1}.* ${r.icono}${r.titulo} _(${durTexto(r.duracion)})_`)
      .join('\n');
    return reply({
      text:
        `📺 Resultados en español:\n${lista}\n\n` +
        'Responde *!drama <número>* para elegir uno.\n' +
        (resultadoBusqueda.filtrado ? '(filtrados por idioma español)' : '(no filtrados: no hallé marcados en español)') +
        '\nPara cancelar: *!drama off*.',
    });
  },
};
