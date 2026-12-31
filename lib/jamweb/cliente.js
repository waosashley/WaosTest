// Cliente "liviano" de Jammable web: usa la sesión Firebase (login con email+contraseña,
// lib/jamweb/login.js) para llamar a la API interna de la web, la misma que pulsa el
// navegador. Los covers salen de la suscripción ilimitada en vez del API de pago.
// Probado en vivo: presign R2 → PUT → POST /api/v2/conversion → getConversion → mp3.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('../datos');
const Tokens = require('./tokens');

const CAL_FILE = path.join(DATA_DIR, 'jamweb-calibracion.jsonl');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

class ErrorWeb extends Error {}

// ── Resolución de voces ────────────────────────────────────────────────────
// La búsqueda pública de la web ignora el término, así que resolvemos así:
//  1. alias fijos de !jam (lib/jammable.js: saori, calamardo, monica, goku…)
//  2. el texto como slug: https://www.jammable.com/<slug> trae el _id en __NEXT_DATA__
// El par _id+código se cachea en data/jamweb-ids.json.
const { FIJAS } = require('../jammable');
const IDS_CACHE = path.join(DATA_DIR, 'jamweb-ids.json');
const idsCache = () => leerJSON2(IDS_CACHE, {});
const guardarId = (codigo, datos) => { const c = idsCache(); c[codigo] = { ...datos, ts: Date.now() }; escribirJSON2(IDS_CACHE, c); };

function leerJSON2(archivo, defecto) { try { return JSON.parse(fs.readFileSync(archivo, 'utf8')); } catch { return defecto; } }
function escribirJSON2(archivo, datos) { try { fs.writeFileSync(archivo, JSON.stringify(datos, null, 1)); } catch {} }

const plano = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const codigoPorAlias = texto => FIJAS.get(plano(texto));
const aSlug = texto => plano(texto).replaceAll(' ', '-');

async function idDePagina(slug) {
  const res = await fetch(`https://www.jammable.com/${encodeURIComponent(slug)}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!res?.ok) return null;
  const html = await res.text().catch(() => '');
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s);
  if (!m) return null;
  let dato;
  try { dato = JSON.parse(m[1]); } catch { return null; }
  const buscar = (o, prof = 0) => {
    if (prof > 8 || !o || typeof o !== 'object') return null;
    if (Array.isArray(o)) { for (const v of o) { const r = buscar(v, prof + 1); if (r) return r; } return null; }
    if (o.artistname && o._id) return o;
    for (const v of Object.values(o)) { const r = buscar(v, prof + 1); if (r) return r; }
    return null;
  };
  const modelo = buscar(dato);
  return modelo?._id && modelo.urlParam ? { id: modelo._id, nombre: modelo.artistname, codigo: modelo.urlParam } : null;
}

async function resolverVoz(texto) {
  const codigo = codigoPorAlias(texto);
  const cache = idsCache();
  // 1. Privadas de la cuenta (P-Club): getMyVoices las lista con su _id
  if (codigo && !cache[codigo]?.id) {
    try {
      const mias = await pedir('/api/user/getMyVoices');
      const modelos = mias?.data?.models || mias?.models || [];
      for (const m of modelos) if (m._id && m.urlParam) guardarId(m.urlParam, { id: m._id, nombre: m.artistname, codigo: m.urlParam });
    } catch {}
  }
  const objetivos = codigo ? [codigo] : [aSlug(texto)];
  for (const obj of objetivos) {
    const fresco = idsCache()[obj];
    if (fresco?.id) return fresco;
    const hallada = await idDePagina(obj);
    if (hallada) { guardarId(hallada.codigo, hallada); return hallada; }
  }
  return null;
}

async function pedir(ruta, metodo = 'GET', cuerpo) {
  const cabeceras = await Tokens.encabezados();
  const opt = { method: metodo, headers: cabeceras };
  if (cuerpo) opt.body = JSON.stringify(cuerpo);
  let res;
  try { res = await fetch(`https://www.jammable.com${ruta}`, { ...opt, signal: AbortSignal.timeout(45000) }); }
  catch { throw new ErrorWeb('la web de Jammable no responde'); }
  const json = await res.json().catch(() => null);
  if (res.status === 401) { await Tokens.accessToken({ forzar: true }).catch(() => {}); }
  if (!res.ok) {
    const e = new ErrorWeb(String(json?.message || json?.error?.message || json?.error || `HTTP ${res.status} en ${ruta}`).slice(0, 200));
    e.status = res.status;
    throw e;
  }
  return json;
}

const haySesion = () => Tokens.haySesion();
const estadoSesion = async () => { const r = await pedir('/api/user'); return r?.data ?? r ?? null; }; // la web manda al usuario suelto, sin «data»

// ¿La cuenta cubre el cover con la suscripción (o créditos web)?
function planCubre(usuario) {
  if (!usuario) return true;
  const subs = usuario.subscriptions || [];
  if (subs.some(s => s.status === 'active')) return true;
  const q = usuario.quota?.conversions;
  if (Number(usuario.credits) > 0 || q?.canConvert === true || q?.hasCredits === true) return true;
  return false;
}

// Voz por nombre (la búsqueda del estudio) → { id, nombre, codigo }
async function buscarVoz(texto) {
  const r = await pedir(`/api/model?search=${encodeURIComponent(texto)}&limit=10&page=1&sortOrder=desc&sortBy=usesLast24Hours`);
  return (r?.data || [])
    .filter(m => m._id && (m.urlParam || m.slug))
    .map(m => ({ id: m._id, nombre: m.artistname, codigo: m.urlParam || m.slug, usa: m.uses }));
}

// Plantilla real de POST /api/v2/conversion grabada en el login (cover de calibración)
function plantillaCalibracion() {
  if (!fs.existsSync(CAL_FILE)) return null;
  const lineas = fs.readFileSync(CAL_FILE, 'utf8').trim().split('\n').filter(Boolean);
  for (let i = lineas.length - 1; i >= 0; i--) {
    try {
      const l = JSON.parse(lineas[i]);
      if (l.metodo === 'POST' && l.url?.endsWith('/api/v2/conversion') && l.estado === 200 && l.solicitud) return JSON.parse(l.solicitud);
    } catch {}
  }
  return null;
}

/** Convierte un mp3 (Buffer) con la voz {id, nombre, codigo}, o con varias ([{…, tono}]): dueto en el que la web reparte quién canta cada parte. `tono` = semitonos (±12 = una octava: hombre↔mujer). Devuelve Buffer mp3 del cover. */
async function convertir(mp3, voz, { nombre = 'Cover del bot', tono = 0 } = {}) {
  const voces = [voz].flat().map(v => ({ ...v, tono: Math.max(-24, Math.min(24, v.tono ?? (tono || 0))) }));
  const pitchScaling = Object.fromEntries(voces.map(v => [v.id, v.tono]));
  // 1. URL firmada de subida (el servidor asocia la carpeta a nuestra cuenta)
  const pre = await pedir('/api/s3/modelS3PresignedUrl');
  const d = pre?.data || pre;
  if (!d?.url) throw new ErrorWeb('la web no me dio la URL de subida');
  const entradaUrl = d.absoluteUrl || String(d.url).split('?')[0];

  // 2. PUT del audio
  const puesta = await fetch(d.url, { method: 'PUT', headers: { 'Content-Type': 'audio/wav' }, body: mp3, signal: AbortSignal.timeout(300000) }).catch(() => null);
  if (!puesta?.ok) throw new ErrorWeb(`no pude subir el audio a la web (HTTP ${puesta?.status})`);

  // 3. Crear la conversión (plantilla calibrada si existe, si no un mínimo viable)
  const base = plantillaCalibracion();
  const cuerpo = {
    ...(base || {}),
    name: nombre,
    voices: voces.map(v => ({ _id: v.id, model_id: v.codigo, pitchScaling: v.tono })),
    settings: base ? { ...base.settings, pitchScaling, name: '' } : { pitchScaling, addEffects: true, voiceVolume: 0, extractBackground: false, skipExtraction: false, highQuality: false, name: '', selectedEffectId: null },
    song_inputs: [{ source_mode: 'upload', title: nombre, input_url: entradaUrl, uploaded_file_id: null }],
  };
  const conv = await pedir('/api/v2/conversion', 'POST', cuerpo);
  const sid = conv?.shortid || conv?.data?.shortid || conv?.conversionId || conv?.data?.conversionId;
  if (!sid) throw new ErrorWeb('empecé el cover pero la web no devolvió identificador');

  // 4. Sondeo (la web usa GET /api/model/getConversion?conversionId=…)
  const fin = Date.now() + 10 * 60 * 1000;
  let fallos = 0, ultimoEstado = '';
  while (Date.now() < fin) {
    await new Promise(r => setTimeout(r, 4000));
    let c;
    try { c = (await pedir(`/api/model/getConversion?conversionId=${encodeURIComponent(sid)}`))?.conversion; fallos = 0; }
    catch (e) { if (++fallos >= 5) throw new ErrorWeb(`se perdió el cover (${e.message})`); continue; }
    ultimoEstado = c?.status || '';
    if (ultimoEstado === 'failed') throw new ErrorWeb('la web no pudo generar el cover (revisa que el audio y la voz estén bien)');
    if (ultimoEstado !== 'success') continue;
    const urlSalida = c?.outputUrls?.audio || c?.outputUrls?.combined;
    if (!urlSalida) throw new ErrorWeb('el cover terminó pero no encuentro el audio');
    const res = await fetch(urlSalida, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180000) }).catch(() => null);
    if (!res?.ok) throw new ErrorWeb('no pude descargar el cover terminado');
    return Buffer.from(await res.arrayBuffer());
  }
  throw new ErrorWeb(`la web tardó demasiado (estado: ${ultimoEstado || 'desconocido'})`);
}

module.exports = { ErrorWeb, haySesion, estadoSesion, planCubre, buscarVoz, resolverVoz, convertir, plantillaCalibracion, nombresFijos: () => [...FIJAS.keys()].filter(n => n.length > 3).join(', ') };
