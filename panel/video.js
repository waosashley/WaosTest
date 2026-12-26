// Editor de video: visor, línea de tiempo y herramientas. Las cuentas (tiempos, color, animación) están en video-modelo.js.
const M = Modelo, $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), copia = x => JSON.parse(JSON.stringify(x));
const lim = (x, a, b) => Math.min(b, Math.max(a, x)), dormir = ms => new Promise(r => setTimeout(r, ms)), nid = () => Math.random().toString(36).slice(2, 10), dec = (n, d = 1) => (+n).toFixed(d).replace('.', ',');
const reloj = s => { const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const FUENTES = ['Nunito', 'Fredoka', 'Poppins', 'Anton', 'Bebas Neue', 'Bangers', 'Pacifico', 'Lobster', 'Caveat', 'Permanent Marker', 'Playfair Display', 'Press Start 2P', 'Special Elite', 'Creepster'];
const PESO = { Nunito: 800, Fredoka: 600, Poppins: 700, Caveat: 700, 'Playfair Display': 800 };
const COLORES = ['#ffffff', '#000000', '#ff4d6d', '#ff8a94', '#ffd23f', '#8fe3a8', '#3fb5e8', '#b98cff'];
const PALETA = v => [...new Set([...COLORES, v])];
const I = {
  x: '<path d="M6 6l12 12M18 6 6 18"/>', ok: '<path d="m5 13 4 4L19 7"/>', mas: '<path d="M12 5v14M5 12h14"/>', menos: '<path d="M5 12h14"/>', des: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', re: '<path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>',
  play: '<path d="M7 4v16l13-8z"/>', pausa: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', llena: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', punto: '<path d="m12 4 8 8-8 8-8-8z"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>', nota: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', txt: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  cc: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11h4M13 11h4M7 15h7M16.5 15h.5"/>',
  recorta: '<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
  sticker: '<path d="M20 12V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h5zM12 20c0-5 3-8 8-8M9 9v1M15 9v1M8.5 14c1 1 2 1.3 3 1.3"/>',
  capas: '<rect x="3" y="3" width="13" height="13" rx="2"/><path d="M20 9v9a3 3 0 0 1-3 3H8"/>', lapiz: '<path d="m4 20 1-5L16 4l4 4L9 19z"/>', tapa: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h8V4M12 12v8M12 12h8" />', marco: '<rect x="6" y="3" width="12" height="18" rx="2"/>', gota: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', ia: '<path d="m12 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v5M16.500 18.500h5"/>', caja: '<path d="M3 7h7l2 2h9v11H3z"/>',
  parte: '<path d="M3 12h4M17 12h4M7 6v12M17 6v12M10 10v4M14 9v6"/>',
  corte: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.500 8 20 19M8.500 16 20 5"/>', basura: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', doble: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>', rapido: '<path d="M4 18a9 9 0 1 1 16 0M12 15l4-5"/>', son: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.500 6a8 8 0 0 1 0 12"/>', voz: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-7 8-7s8 2 8 7"/>',
  filtro: '<circle cx="9" cy="10" r="6"/><circle cx="15" cy="14" r="6"/>', ajuste: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', fx: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>', mueve: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>', tr: '<path d="M4 5h6v14H4zM20 5h-6v14h6z"/><path d="m10 9 4 3-4 3"/>', ajusta: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 6v12M16 6v12"/>', gira: '<path d="M20 12a8 8 0 1 1-3-6l3 3M20 4v5h-5"/>', eh: '<path d="M12 3v18M9 7 3 17h6zM15 7l6 10h-6z"/>', ev: '<path d="M3 12h18M7 9 17 3v6zM7 15l10 6v-6z"/>',
  atras: '<path d="M11 6 5 12l6 6M19 6l-6 6 6 6"/>', firme: '<rect x="5" y="8" width="14" height="8" rx="2"/><path d="M2 6v12M22 6v12"/>', hielo: '<path d="M12 3v18M4 7.500l16 9M20 7.500l-16 9"/>', separa: '<path d="M4 6h9M4 12h6M4 18h9M20 6v12M17 15l3 3 3-3"/>', izq: '<path d="m14 6-6 6 6 6"/>', der: '<path d="m10 6 6 6-6 6"/>', tiempo: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', cambia: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>', op: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 8h7M12 13h8M12 18h5"/>', forma: '<circle cx="8" cy="9" r="5"/><rect x="11" y="11" width="10" height="10" rx="2"/>', croma: '<path d="M4 20 14 10M12 4l8 8M15 3l6 6-3 1-4-4z"/>', sube: '<path d="M12 20V5M6 11l6-6 6 6"/>', baja: '<path d="M12 4v15M6 13l6 6 6-6"/>', descarga: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>', manda: '<path d="m3 11 18-8-6 18-4-7z"/>', salir: '<path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9"/>',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

/* ---------- Estado ---------- */
let MED = {}, INFO = {}, P = nuevo(), sel = null, t = 0, vistaT = null, anda = false, vivo = false, pps = 60, Ti = { filas: [], total: 0 }, W = 270, H = 480;
let hist = [], hp = -1, hojaActual = null, final = null, grupoTexto = '';
function nuevo() { return { formato: 'original', fondo: { tipo: 'borroso', color: '#000000' }, nivelar: false, clips: [], capas: [], audios: [], subs: null }; }
const LISTA = { clip: 'clips', capa: 'capas', audio: 'audios' };
const obj = (s = sel) => s && P[LISTA[s.k]].find(x => x.id === s.id);
const iClip = id => P.clips.findIndex(c => c.id === id);
const tramoDe = (k, o) => { if (k === 'clip') { const f = Ti.filas[iClip(o.id)]; return [f.t0, f.t1]; } if (k === 'capa') return [o.t0, o.t1]; return [o.t0, o.t0 + (o.fin - o.ini) / o.vel]; };
const BASE = { x: 0, y: 0, z: 1, ang: 0, kf: [] }, IMG = () => ({ aj: {}, fx: {}, filtro: '', eh: false, ev: false }), SON = { vol: 1, mudo: false, voz: '', ruido: false, fe: 0, fs: 0 };
const hacerClip = (m, x = {}) => ({ id: nid(), m, ini: 0, fin: MED[m].tipo === 'imagen' ? 3 : MED[m].dur, vel: 1, enc: 'caber', ...copia(BASE), ...IMG(), ...SON, mov: '', tr: null, ...x });
const hacerCapa = (tipo, x) => ({ id: nid(), tipo, t0: t, t1: t + 3, ...copia(BASE), op: 1, ent: '', sal: '', bucle: '', ...x });

let tv; const decir = (s, ms) => { if (!s) return; clearTimeout(tv); $('aviso').textContent = s; $('aviso').hidden = false; tv = setTimeout(() => { $('aviso').hidden = true; }, ms || Math.max(2800, s.length * 65)); };
const OTRO = 'Escribe !videoeditor en WhatsApp para recibir otro enlace.';
function fin(titulo, texto) { vivo = false; pausar(); callar(); if ($('dlg').open) $('dlg').close(); $('todo').innerHTML = `<div class="fin"><span class="cara"></span><h1>${esc(titulo)}</h1><p>${esc(texto)}</p></div>`; fetch('logo', { headers: { 'X-Auto': '1' } }).then(r => (r.ok ? r.blob() : null)).then(b => b && document.documentElement.style.setProperty('--cara', `url(${URL.createObjectURL(b)})`)).catch(() => {}); }
async function api(ruta, datos, { auto, inicio } = {}) {
  const bin = datos instanceof Blob; let r;
  try { r = await fetch(ruta, { method: datos ? 'POST' : 'GET', headers: { ...(datos && { 'Content-Type': bin ? 'application/octet-stream' : 'application/json', 'X-Panel': '1' }), ...(auto && { 'X-Auto': '1' }) }, body: datos ? (bin ? datos : JSON.stringify(datos)) : undefined }); } catch { throw Object.assign(Error('No hay conexión con el bot. Revisa tu internet.'), { red: true }); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !inicio) { fin('Esta página se cerró', `Pasó mucho tiempo sin usarla o abriste otra. Tu proyecto se guarda 2 horas. ${OTRO}`); throw Error(''); }
  if (!r.ok) throw Object.assign(Error(j.error || 'El bot no contestó bien. Prueba otra vez.'), { status: r.status, red: r.status >= 500 });
  return j;
}
const falla = e => { if (e?.message) decir(e.message); };

/* ---------- Historial y guardado ---------- */
let tg;
const guardar = () => { clearTimeout(tg); tg = setTimeout(() => api('api/proyecto', { proyecto: P }).catch(() => {}), 1200); };
function recalcular() { Ti = M.tiempos(P.clips); const d = M.medidas(P, MED, 480); if (d.W !== W || d.H !== H) { W = d.W; H = d.H; medirVisor(); } t = lim(t, 0, Ti.total); }
// Termina un cambio: se apunta para poder deshacerlo
function hecho() {
  recalcular();
  const s = JSON.stringify(P);
  if (s !== hist[hp]) { hist = hist.slice(Math.max(0, hp - 80), hp + 1); hist.push(s); hp = hist.length - 1; guardar(); }
  pintarTodo();
}
function ir(n) { if (!(n in hist)) return; hp = n; P = JSON.parse(hist[n]); if (sel && !obj()) sel = null; recalcular(); guardar(); cerrarHoja(); pintarTodo(); }
function pintarTodo() { if (!vivo) return; linea(); barra(); pedir(); $('des').disabled = hp <= 0; $('re').disabled = hp >= hist.length - 1; $('exp').disabled = !P.clips.length; $('vacio').hidden = !!P.clips.length; }
function elegir(k, id) { const antes = sel; sel = k ? { k, id } : null; if (hojaActual && (antes?.id !== sel?.id)) cerrarHoja(); const o = k === 'clip' && obj(), f = o && Ti.filas[iClip(id)]; if (f && (t < f.t0 + f.td || t > f.t1 - 0.03)) t = t < f.t0 + f.td ? f.t0 + f.td + 0.01 : f.t1 - 0.05; linea(); barra(); pedir(); }

/* ---------- Archivos ---------- */
const esperas = new Map(); // id del archivo -> funciones que esperan a que esté listo
const listo = id => new Promise((ok, mal) => { const m = MED[id]; if (m?.estado === 'listo') return ok(m); if (m?.estado === 'error') return mal(Error(`«${m.nombre}»: ${m.error}`)); (esperas.get(id) || esperas.set(id, []).get(id)).push([ok, mal]); sondear(); });
let sondeo = null;
function sondear() {
  if (sondeo || !vivo) return;
  sondeo = setTimeout(async () => {
    sondeo = null;
    try { recibir(await api('api/estado', null, { auto: true })); } catch (e) { if (!e.message) return; }
    if (esperas.size || Object.values(MED).some(m => m.estado === 'preparando') || ['cola', 'haciendo'].includes(final?.estado)) sondear();
  }, 900);
}
function recibir(r) {
  const subiendo = Object.entries(MED).filter(([, m]) => m.estado === 'subiendo');
  MED = Object.fromEntries([...r.medios.map(m => [m.id, m]), ...subiendo]);
  const antes = final; final = r.final;
  if (antes?.id === final?.id && antes?.estado !== final?.estado && ['listo', 'error'].includes(final?.estado) && !viendo) { viendo = true; firmaE = ''; }
  for (const [id, l] of esperas) { const m = MED[id]; if (m && !['listo', 'error'].includes(m.estado)) continue; esperas.delete(id); for (const [ok, mal] of l) if (m?.estado === 'listo') ok(m); else mal(Error(m ? `«${m.nombre}»: ${m.error}` : 'Ese archivo ya no está.')); }
  for (const id of r.nuevos || []) listo(id).then(m => { meter(id, m.tipo === 'audio' ? 'audio' : 'clip'); }, falla);
  carga(); if (hojaActual === 'archivos') abrirHoja('archivos'); pintarExportar();
}
function carga() {
  if (!$('carga')) return;
  const s = Object.values(MED).filter(m => m.estado === 'subiendo'), p = Object.values(MED).filter(m => m.estado === 'preparando');
  const m = s[0] || p[0]; $('carga').hidden = !m;
  if (m) $('carga').textContent = `${s.length ? 'Subiendo' : 'Preparando'} ${m.nombre} ${m.avance ? `· ${Math.round(m.avance)} %` : '…'}${s.length + p.length > 1 ? ` (y ${s.length + p.length - 1} más)` : ''}`;
}
async function subir(f) {
  if (f.size > INFO.maximo) throw Error(`«${f.name}» pesa demasiado (máximo ${INFO.maximo / 1048576} MB).`);
  const tmp = `sube-${nid()}`; MED[tmp] = { id: tmp, nombre: f.name || 'Archivo', estado: 'subiendo', avance: 0 }; carga();
  try {
    const { k } = await api('api/subir', { nombre: f.name || 'Archivo', bytes: f.size });
    let van = 0, fallos = 0;
    for (;;) {
      try {
        const r = await api(`api/trozo?k=${k}&desde=${van}`, f.slice(van, van + INFO.trozo));
        van = r.van; fallos = 0; if (MED[tmp]) MED[tmp].avance = van / f.size * 100; carga();
        if (r.medio) { MED[r.medio] = { id: r.medio, nombre: f.name, estado: 'preparando' }; return r.medio; }
      } catch (e) { if (!e.red || ++fallos > 6) throw e; await dormir(1000 * fallos); }
    }
  } finally { delete MED[tmp]; carga(); }
}
let paraQue = null, desdeT = 0; // la aguja se apunta al elegir: puede moverse mientras el archivo llega
function pedirArchivos(que, acepta, varios = true) { paraQue = que; desdeT = t; const e = $('elige'); e.accept = acepta; e.multiple = varios; e.value = ''; e.click(); }
async function alElegir(archivos) {
  const que = paraQue, x0 = desdeT; let donde = null; if (['musica', 'video', 'encima'].includes(hojaActual)) cerrarHoja();
  for (const f of archivos) { try { const id = await subir(f); await listo(id); donde = meter(id, que, donde, x0); } catch (e) { falla(e); } }
}
// Pone un archivo ya listo en el proyecto
function meter(id, que, tras = null, x0 = t) {
  const m = MED[id]; if (!m) return null;
  if (que === 'archivo') return decir(`«${m.nombre}» está en Mis archivos`), null;
  if (que?.cambia) { const o = obj(que.cambia); if (!o || (m.tipo === 'audio') !== (que.cambia.k === 'audio')) return decir('Ese archivo no sirve para eso.'), null; const largo = o.fin - o.ini; o.m = id; o.rec = null; o.ini = 0; o.fin = m.tipo === 'imagen' ? largo : Math.min(largo, m.dur); hecho(); return null; }
  if (m.tipo === 'audio' || (que === 'audio' && m.audio)) {
    if (!P.clips.length) decir('El sonido ya está puesto. Añade un video o una foto para verlo.');
    x0 = Math.min(x0, Math.max(0, Ti.total - 0.2)); const queda = Ti.total - x0, a = { id: nid(), m: id, ini: 0, fin: queda > 0.5 ? Math.min(m.dur, queda) : m.dur, t0: x0, vel: 1, ...SON, bajar: false }; P.audios.push(a); hecho(); elegir('audio', a.id); return null;
  }
  if (que === 'audio') return decir(`«${m.nombre}» no tiene sonido.`), null;
  const pega = que === 'sticker'; if (pega) { que = 'capa'; x0 = Math.min(x0, Math.max(0, Ti.total - 1)); }
  if (que === 'capa' && P.clips.length) { const c = hacerCapa('medio', { m: id, ...IMG(), ...SON, ini: 0, fin: m.tipo === 'imagen' ? 3 : m.dur, vel: 1, z: pega ? 0.35 : m.ancho >= m.alto ? 0.6 : 0.4, forma: '', croma: null, t0: x0, t1: x0 + 3 }); if (m.tipo === 'video') c.t1 = c.t0 + m.dur; P.capas.push(c); hecho(); elegir('capa', c.id); return null; }
  const c = hacerClip(id); let i = tras ? iClip(tras) + 1 : P.clips.length;
  if (!tras && P.clips.length) { const j = clipEn(x0); if (j >= 0 && x0 > 0.05) i = j + 1; }
  P.clips.splice(i, 0, c); const primero = P.clips.length === 1; recalcular(); if (!primero) t = Ti.filas[i].t0 + 0.02; hecho(); irA(t); return c.id;
}
const clipEn = x => { let r = -1; Ti.filas.forEach((f, i) => { if (x >= f.t0 && (x < f.t1 || i === Ti.filas.length - 1)) r = i; }); return r; };

/* ---------- Reproductores: cada video o sonido visible tiene el suyo ---------- */
const reps = new Map(), fotos = new Map(); let ctxA = null;
function rep(clave, m) {
  let r = reps.get(clave);
  if (r && r.m !== m) { soltar(clave); r = null; }
  if (!r) {
    const e = document.createElement(MED[m]?.tipo === 'video' ? 'video' : 'audio');
    e.playsInline = true; e.preload = 'auto'; e.src = `api/medio/${m}`; r = { e, m, uso: 0 };
    for (const n of ['seeked', 'loadeddata']) e.addEventListener(n, () => { if (!anda) pedir(); });
    e.load(); reps.set(clave, r);
  }
  r.uso = performance.now(); return r;
}
function soltar(clave) { const r = reps.get(clave); if (!r) return; r.e.pause(); r.e.removeAttribute('src'); r.e.load(); r.nodos?.forEach(n => n.disconnect()); reps.delete(clave); }
function foto(m) { let f = fotos.get(m); if (!f) { f = new Image(); f.onload = pedir; f.src = `api/medio/${m}`; fotos.set(m, f); } return f; }
// Volumen de más del 100 % y voces: solo con Web Audio. Las que el navegador no puede imitar suenan en la vista previa exacta.
const SOLO_FINAL = ['ardilla', 'grave', 'robot'];
function conectar(r, voz) {
  if (!ctxA || r.voz === voz) return;
  r.src ||= ctxA.createMediaElementSource(r.e); r.nodos?.forEach(n => n.disconnect()); r.src.disconnect();
  const g = r.g = ctxA.createGain(), pone = (n, x) => { r.nodos.push(n); Object.assign(n, x); return n; }; r.nodos = [g]; r.voz = voz; let u = r.src;
  const filtro = (type, f) => { const n = pone(ctxA.createBiquadFilter(), { type }); n.frequency.value = f; u.connect(n); u = n; };
  const ecos = l => { for (const [s, v] of l) { const d = pone(ctxA.createDelay(1)), h = pone(ctxA.createGain()); d.delayTime.value = s; h.gain.value = v; u.connect(d); d.connect(h); h.connect(g); } };
  if (voz === 'telefono') { filtro('highpass', 400); filtro('lowpass', 3000); } else if (voz === 'agua') filtro('lowpass', 450);
  else if (voz === 'eco') ecos([[0.22, 0.45], [0.44, 0.25]]); else if (voz === 'cueva') ecos([[0.06, 0.5], [0.097, 0.4], [0.143, 0.3], [0.21, 0.2]]);
  else if (voz === 'karaoke') { const s = pone(ctxA.createChannelSplitter(2)), a = pone(ctxA.createGain()), b = pone(ctxA.createGain()); a.gain.value = 0.7; b.gain.value = -0.7; u.connect(s); s.connect(a, 0); s.connect(b, 1); a.connect(g); b.connect(g); u = null; }
  else if (voz === 'saturado') { const w = pone(ctxA.createWaveShaper()), c = new Float32Array(1024); for (let i = 0; i < 1024; i++) c[i] = Math.tanh((i / 512 - 1) * 20) * 0.6; w.curve = c; u.connect(w); u = w; }
  u?.connect(g); g.connect(ctxA.destination);
}
const rampa = (o, u, dur) => (o.fe ? lim(u / o.fe, 0, 1) : 1) * (o.fs ? lim((dur - u) / o.fs, 0, 1) : 1);
function poner(clave, o, quiere, vol) {
  const { e } = rep(clave, o.m), r = reps.get(clave), m = MED[o.m]; quiere = lim(quiere, 0, Math.max(0, (m.dur || 0) - 0.02));
  if (anda) {
    if (e.playbackRate !== lim(o.vel, 0.0625, 16)) e.playbackRate = lim(o.vel, 0.0625, 16);
    if (!e.seeking && Math.abs(e.currentTime - quiere) > (e.paused ? 0.06 : 0.28 * Math.max(1, o.vel))) e.currentTime = quiere;
    conectar(r, o.voz || ''); if (r.g) r.g.gain.value = vol; else e.volume = lim(vol, 0, 1);
    if (e.paused) e.play().catch(() => {});
  } else { if (!e.paused) e.pause(); if (!e.seeking && Math.abs(e.currentTime - quiere) > 0.02) e.currentTime = quiere; }
  return e.readyState >= 2 && !(e.seeking && anda);
}
// Lleva cada reproductor a su sitio. Devuelve false si a la imagen principal le falta algo por cargar.
function sincronizar(x) {
  const usados = new Set(); let bien = true;
  P.clips.forEach((c, i) => {
    const f = Ti.filas[i]; if (!f || MED[c.m]?.tipo !== 'video') return; const k = `c${c.id}`, dentro = x >= f.t0 && x < f.t1 || (i === P.clips.length - 1 && x >= f.t1);
    if (dentro) { usados.add(k); const s = Ti.filas[i + 1], cruce = (f.td && x < f.t0 + f.td ? (x - f.t0) / f.td : 1) * (s?.td && x > s.t0 ? 1 - (x - s.t0) / s.td : 1); if (!poner(k, c, c.ini + (x - f.t0) * c.vel, c.mudo ? 0 : c.vol * rampa(c, x - f.t0, f.dur) * cruce)) bien = false; }
    else if (f.t0 > x && f.t0 - x < 2.5) { usados.add(k); const { e } = rep(k, c.m); if (!e.paused) e.pause(); if (!e.seeking && Math.abs(e.currentTime - c.ini) > 0.03) e.currentTime = c.ini; }
  });
  for (const c of P.capas) if (c.tipo === 'medio' && MED[c.m]?.tipo === 'video' && x >= c.t0 && x < c.t1) { usados.add(`k${c.id}`); poner(`k${c.id}`, c, c.ini + (x - c.t0) * c.vel, c.mudo ? 0 : c.vol * rampa(c, x - c.t0, c.t1 - c.t0)); }
  for (const a of P.audios) { const d = (a.fin - a.ini) / a.vel; if (MED[a.m] && x >= a.t0 && x < a.t0 + d && (anda || reps.has(`a${a.id}`))) { usados.add(`a${a.id}`); poner(`a${a.id}`, a, a.ini + (x - a.t0) * a.vel, a.mudo ? 0 : a.vol * rampa(a, x - a.t0, d)); } }
  for (const [k, r] of reps) if (!usados.has(k)) { if (!r.e.paused) r.e.pause(); if (reps.size > 7 && performance.now() - r.uso > 800) soltar(k); }
  return bien;
}

/* ---------- Efectos de imagen (WebGL): las mismas cuentas que hace ffmpeg al final ---------- */
const gl = (() => {
  const cv = document.createElement('canvas'), g = cv.getContext('webgl', { premultipliedAlpha: true, antialias: false }); if (!g) return null;
  const VS = 'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;varying vec2 u;uniform sampler2D s;uniform vec2 r;uniform vec4 a,b,c;uniform float bo,ni,vi,gr,px,gt,se;uniform vec4 cr;uniform float cb;
  vec4 lee(vec2 q){return texture2D(s,clamp(q,0.,1.));}
  float azar(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233))+se)*43758.5453);}
  vec4 mira(vec2 q){if(px>1.)q=(floor(q*r/px)+.5)*px/r;if(bo<.3)return lee(q);vec4 t=vec4(0.);float w=0.;for(int i=-4;i<=4;i++)for(int j=-4;j<=4;j++){vec2 d=vec2(float(i),float(j))*.55;float k=exp(-dot(d,d)*.5);t+=lee(q+d*bo/r)*k;w+=k;}return t/w;}
  void main(){vec4 x=mira(u);if(ni>0.){vec2 d=1.5/r;vec4 m=(lee(u+vec2(d.x,0.))+lee(u-vec2(d.x,0.))+lee(u+vec2(0.,d.y))+lee(u-vec2(0.,d.y)))*.25;x.rgb+=(x.rgb-m.rgb)*ni*2.;}
  if(gt>0.){x.r=mira(u+vec2(gt/r.x,0.)).r;x.b=mira(u-vec2(gt/r.x,0.)).b;}
  if(cr.a>0.){float d=distance(lee(u).rgb,cr.rgb)/1.7320508;x.a*=cb>.0001?clamp((d-cr.a)/cb,0.,1.):step(cr.a,d);}
  vec4 e=vec4(clamp(x.rgb,0.,1.),1.);vec3 f=clamp(vec3(dot(a,e),dot(b,e),dot(c,e)),0.,1.);
  if(gr>0.)f+=(azar(floor(u*r))-.5)*gr*.176;if(vi>0.){float k=cos(vi*1.1*length((u-.5)*r)/(length(r)*.5));f*=k*k*k*k;}
  gl_FragColor=vec4(clamp(f,0.,1.)*x.a,x.a);}`;
  const pr = g.createProgram(); for (const [ti, tx] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const s = g.createShader(ti); g.shaderSource(s, tx); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) { console.error(g.getShaderInfoLog(s)); return null; } g.attachShader(pr, s); }
  g.linkProgram(pr); g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(pr, 0, 'p'); g.linkProgram(pr); g.useProgram(pr); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const U = Object.fromEntries(['r', 'a', 'b', 'c', 'bo', 'ni', 'vi', 'gr', 'px', 'gt', 'se', 'cr', 'cb'].map(n => [n, g.getUniformLocation(pr, n)]));
  return (src, o, w, h, x) => {
    if (g.isContextLost()) return src;
    w = Math.max(2, Math.round(Math.min(w, 1280))); h = Math.max(2, Math.round(Math.min(h, 1280))); if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h; g.viewport(0, 0, w, h);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
    const fx = o.fx || {}, m = M.matriz(o) || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], s = Math.min(w, h), k = o.croma;
    g.uniform2f(U.r, w, h); g.uniform4fv(U.a, m.slice(0, 4)); g.uniform4fv(U.b, m.slice(4, 8)); g.uniform4fv(U.c, m.slice(8)); g.uniform1f(U.bo, (fx.borroso || 0) * s * 0.03); g.uniform1f(U.ni, fx.nitidez || 0); g.uniform1f(U.vi, o.tipo ? 0 : fx.vineta || 0); g.uniform1f(U.gr, fx.grano || 0);
    g.uniform1f(U.px, fx.pixel ? Math.max(2, Math.round(s * fx.pixel * 0.08)) : 0); g.uniform1f(U.gt, fx.glitch ? Math.max(1, fx.glitch * w * 0.02) : 0); g.uniform1f(U.se, (x * 7) % 6);
    g.uniform4f(U.cr, ...(k ? [1, 3, 5].map(i => parseInt(k.c.slice(i, i + 2), 16) / 255) : [0, 0, 0]), k ? k.s : 0); g.uniform1f(U.cb, k ? k.b : 0);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); return cv;
  };
})();
const conEfecto = o => gl && (M.matriz(o) || Object.values(o.fx || {}).some(Boolean) || o.croma);

/* ---------- Visor ---------- */
const hoja2d = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tA = hoja2d(2, 2), tB = hoja2d(2, 2), tM = hoja2d(2, 2), chico = hoja2d(2, 2), medio = hoja2d(2, 2);
const talla = (c, w, h) => { if (c.width !== w) c.width = w; if (c.height !== h) c.height = h; return c.getContext('2d'); };
// Sticker animado: su lámina trae todos los cuadros y aquí se saca el que toca. Se repite solo.
const laminas = new Map();
function cuadroDe(m, f, u) {
  const a = m.anim, j = Math.floor(Math.max(0, u) * a.fps + 1e-6) % a.n; let l = laminas.get(m.id); if (!l) laminas.set(m.id, l = { cv: hoja2d(a.w, a.h), j: -1 });
  if (l.j !== j) { const x = l.cv.getContext('2d'); x.clearRect(0, 0, a.w, a.h); x.drawImage(f, j % a.cols * a.w, Math.floor(j / a.cols) * a.h, a.w, a.h, 0, 0, a.w, a.h); l.j = j; } return l.cv;
}
const mira = m => `api/${m.anim ? 'tira' : 'medio'}/${m.id}`;
// Solo el trozo recortado de un clip o una capa
const tR = hoja2d(2, 2);
function fuente(clave, o, u) { const f = fuenteEntera(clave, o, u), q = o.rec; if (!f || !q) return f; const a = f.videoWidth || f.naturalWidth || f.width, b = f.videoHeight || f.naturalHeight || f.height, w = a * q.w, h = b * q.h, k = Math.min(1, 1280 / Math.max(w, h)), x = talla(tR, Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k))); x.clearRect(0, 0, tR.width, tR.height); x.drawImage(f, a * q.x, b * q.y, w, h, 0, 0, tR.width, tR.height); return tR; }
function fuenteEntera(clave, o, u) { const m = MED[o.m]; if (!m || m.estado !== 'listo') return null; if (m.tipo === 'imagen') { const f = foto(o.m); if (!f.complete || !f.naturalWidth) return null; return m.anim ? cuadroDe(m, f, u ?? (o === obj() ? local(o) : 0)) : f; } const r = reps.get(clave); return r && r.e.readyState >= 2 ? r.e : null; }
function dibujarClip(x, i, tt) {
  const c = P.clips[i], f = Ti.filas[i], m = MED[c.m], src = m && fuente(`c${c.id}`, c, lim(tt - f.t0, 0, f.dur)); x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); if (!src) return;
  const u = lim(tt - f.t0, 0, f.dur), e = M.estado(c, f.dur), b = M.encajar(c, m, W, H), z = e.z.v(u), w = b.w * z, h = b.h * z, ang = e.ang.v(u), px = e.x.v(u), py = e.y.v(u);
  const img = conEfecto(c) ? gl(src, c, b.w, b.h, u) : src, lado = Math.abs(Math.round(ang / Math.PI * 2)) % 2 === 1, recto = Math.abs(Math.sin(ang * 2)) < 1e-3;
  if (!(recto && !px && !py && (lado ? h : w) >= W - 1 && (lado ? w : h) >= H - 1)) {
    if (P.fondo.tipo === 'color') { x.fillStyle = P.fondo.color; x.fillRect(0, 0, W, H); } else {
      const a = Math.round(W / 12), d = Math.round(H / 12), k = talla(chico, a, d), r = Math.max(a / b.w, d / b.h); k.clearRect(0, 0, a, d); k.filter = 'blur(2px)'; k.drawImage(img, (a - b.w * r) / 2 - 1, (d - b.h * r) / 2 - 1, b.w * r + 2, b.h * r + 2); k.filter = 'none';
      x.imageSmoothingQuality = 'high'; x.drawImage(chico, 0, 0, W, H); x.fillStyle = '#00000018'; x.fillRect(0, 0, W, H);
    }
  }
  x.save(); x.translate(W / 2 + W * px, H / 2 + H * py); x.rotate(ang); x.scale(c.eh ? -1 : 1, c.ev ? -1 : 1); x.drawImage(img, -w / 2, -h / 2, w, h); x.restore();
}
function mezclar(x, tipo, p, A, B) {
  const po = (c, dx = 0, dy = 0) => x.drawImage(c, dx, dy), zona = f => { po(A); x.save(); x.beginPath(); f(); x.clip(); po(B); x.restore(); }, q = 1 - p, R = Math.hypot(W, H) / 2;
  switch (tipo) {
    case 'fadeblack': case 'fadewhite': { // la misma curva que usa ffmpeg
      const ss = (a, v) => { const u = lim((v - a) / (1 - a), 0, 1); return u * u * (3 - 2 * u); }, a = ss(0.8, q) * q, b = (1 - ss(0.2, q)) * p, n = tipo === 'fadeblack' ? 0 : Math.round((1 - a - b) * 255);
      x.fillStyle = `rgb(${n},${n},${n})`; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter'; x.globalAlpha = a; po(A); x.globalAlpha = b; po(B); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; break; }
    case 'slideleft': po(A, -p * W); po(B, q * W); break; case 'slideright': po(A, p * W); po(B, -q * W); break; case 'slideup': po(A, 0, -p * H); po(B, 0, q * H); break; case 'slidedown': po(A, 0, p * H); po(B, 0, -q * H); break;
    case 'wipeleft': zona(() => x.rect(q * W, 0, W, H)); break; case 'wiperight': zona(() => x.rect(0, 0, p * W, H)); break; case 'wipeup': zona(() => x.rect(0, q * H, W, H)); break; case 'wipedown': zona(() => x.rect(0, 0, W, p * H)); break;
    case 'circleopen': case 'circleclose': { // borde suave, como el de ffmpeg
      const abre = tipo === 'circleopen', k = talla(tM, W, H), g = k.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R), base = ((abre ? q : p) - 0.5) * 3; k.globalCompositeOperation = 'copy'; k.drawImage(B, 0, 0);
      for (let i = 0; i <= 16; i++) { const u = lim(i / 16 + base, 0, 1), v = u * u * (3 - 2 * u); g.addColorStop(i / 16, `rgba(0,0,0,${abre ? 1 - v : v})`); } k.globalCompositeOperation = 'destination-in'; k.fillStyle = g; k.fillRect(0, 0, W, H); po(A); po(tM); break; }
    case 'radial': zona(() => { x.moveTo(W / 2, H / 2); x.arc(W / 2, H / 2, R * 2, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); }); break;
    case 'zoomin': { const f = (a, b) => { const u = lim((q - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, k = Math.max(0.004, f(0.5, 1)); x.drawImage(A, W * (1 - k) / 2, H * (1 - k) / 2, W * k, H * k, 0, 0, W, H); x.globalAlpha = 1 - f(0, 0.5); po(B); x.globalAlpha = 1; break; }
    default: po(A); x.globalAlpha = p; po(B); x.globalAlpha = 1;
      if (tipo === 'pixelize') { const n = Math.max(2, Math.round(Math.min(p, q) * 2 * W / 12)), k = talla(medio, Math.ceil(W / n), Math.ceil(H / n)); k.drawImage(x.canvas, 0, 0, medio.width, medio.height); x.imageSmoothingEnabled = false; x.drawImage(medio, 0, 0, W, H); x.imageSmoothingEnabled = true; }
  }
}
/* Los textos se dibujan aquí, también para el video final: así las letras y los emojis salen iguales */
const letras = new Map();
function dibujarTexto(c, an, zm) {
  const clave = JSON.stringify([c.txt, c.tam, c.color, c.fuente, c.borde, c.colorB, c.fondo, c.colorF, c.sombra, c.alin, an, zm]); let cv = letras.get(clave); if (cv) return cv;
  const px = c.tam * an * zm, letra = `${PESO[c.fuente] || 400} ${px}px "${c.fuente || 'Nunito'}", system-ui, sans-serif`, k = hoja2d(2, 2).getContext('2d'); k.font = letra;
  const tope = an * zm * 0.94, filas = [];
  for (const l of (c.txt || 'Texto').split('\n')) { let s = ''; for (const p of l.split(/(?<= )/)) { if (s && k.measureText((s + p).trimEnd()).width > tope) { filas.push(s.trimEnd()); s = ''; } s += p; while (k.measureText(s).width > tope && [...s].length > 1) { const cs = [...s]; let n = cs.length - 1; while (n > 1 && k.measureText(cs.slice(0, n).join('')).width > tope) n--; filas.push(cs.slice(0, n).join('')); s = cs.slice(n).join(''); } } filas.push(s.trimEnd()); }
  const paso = px * 1.2, borde = c.borde * px * 0.28, aire = px * (c.fondo ? 0.32 : 0.12) + borde + c.sombra * px * 0.25, largo = Math.max(...filas.map(f => k.measureText(f).width), px * 0.3);
  cv = hoja2d(Math.max(2, Math.ceil((largo + aire * 2) / 2) * 2), Math.max(2, Math.ceil((filas.length * paso + aire * 2) / 2) * 2)); const x = cv.getContext('2d');
  if (c.fondo) { x.globalAlpha = c.fondo; x.fillStyle = c.colorF; x.beginPath(); x.roundRect(0, 0, cv.width, cv.height, px * 0.25); x.fill(); x.globalAlpha = 1; }
  x.font = letra; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.textAlign = c.alin === 'izq' ? 'left' : c.alin === 'der' ? 'right' : 'center'; const X = c.alin === 'izq' ? aire : c.alin === 'der' ? cv.width - aire : cv.width / 2;
  filas.forEach((f, i) => {
    const y = aire + paso * (i + 0.5); if (c.sombra) { x.shadowColor = `rgba(0,0,0,${0.4 + c.sombra * 0.6})`; x.shadowBlur = px * 0.18 * c.sombra; x.shadowOffsetY = px * 0.07 * c.sombra; }
    if (borde) { x.strokeStyle = c.colorB; x.lineWidth = borde * 2; x.strokeText(f, X, y); x.shadowColor = 'transparent'; } x.fillStyle = c.color; x.fillText(f, X, y); x.shadowColor = 'transparent';
  });
  if (letras.size > 60) letras.clear(); letras.set(clave, cv); return cv;
}
// Tamaño y sitio de una capa en el cuadro
function medidaCapa(c, tt) {
  const dur = c.t1 - c.t0, e = M.estado(c, dur), u = lim(tt - c.t0, 0, dur), z = e.z.v(u); let w, h;
  if (c.tipo === 'censura') { w = c.w * W; h = c.h * H; } else if (c.tipo === 'texto') { const cv = dibujarTexto(c, W, 1); w = cv.width * z; h = cv.height * z; } else { const m = M.lados(c, MED[c.m]); w = z * W; h = w * m.alto / m.ancho; }
  let x = W / 2 + W * e.x.v(u), y = H / 2 + H * e.y.v(u); if (c.tipo === 'censura') { x = lim(x, w / 2, W - w / 2); y = lim(y, h / 2, H - h / 2); }
  return { x, y, w, h, ang: e.ang.v(u), op: M.opacidad(c, dur, u), u };
}
function dibujarCapa(x, c, tt) {
  const d = medidaCapa(c, tt);
  if (c.tipo === 'censura') {
    const X = d.x - d.w / 2, Y = d.y - d.h / 2; if (c.modo === 'color') { x.fillStyle = c.color; x.fillRect(X, Y, d.w, d.h); return; }
    const l = c.modo === 'pixel' ? Math.max(4, Math.min(W, H) / 28) : Math.min(W, H) * 0.045, k = talla(medio, Math.max(2, Math.round(d.w / l)), Math.max(2, Math.round(d.h / l))); k.imageSmoothingQuality = 'high'; k.drawImage(x.canvas, X, Y, d.w, d.h, 0, 0, medio.width, medio.height);
    x.imageSmoothingEnabled = c.modo !== 'pixel'; x.drawImage(medio, X, Y, d.w, d.h); x.imageSmoothingEnabled = true; return;
  }
  let img = c.tipo === 'texto' ? dibujarTexto(c, W, lim(M.mayorZ(c), 1, 4)) : fuente(`k${c.id}`, c, d.u); if (!img) return; if (c.tipo === 'medio' && conEfecto(c)) img = gl(img, c, d.w, d.h, d.u);
  x.save(); x.globalAlpha = d.op; x.translate(d.x, d.y); x.rotate(d.ang); if (c.forma) { x.beginPath(); if (c.forma === 'circulo') x.arc(0, 0, Math.min(d.w, d.h) / 2, 0, 7); else x.roundRect(-d.w / 2, -d.h / 2, d.w, d.h, Math.min(d.w, d.h) * 0.12); x.clip(); }
  x.scale(c.eh ? -1 : 1, c.ev ? -1 : 1); x.drawImage(img, -d.w / 2, -d.h / 2, d.w, d.h); x.restore();
}
function dibujar(x, tt) {
  const act = Ti.filas.map((f, i) => (tt >= f.t0 && tt < f.t1 ? i : -1)).filter(i => i >= 0); if (!act.length && Ti.filas.length) act.push(Ti.filas.length - 1);
  if (act.length > 1) { const [a, b] = act.slice(-2), f = Ti.filas[b]; dibujarClip(talla(tA, W, H), a, tt); dibujarClip(talla(tB, W, H), b, tt); mezclar(x, P.clips[b].tr?.t, lim((tt - f.t0) / f.td, 0, 1), tA, tB); } else if (act.length) dibujarClip(x, act[0], tt);
  for (const c of P.capas) if (tt >= c.t0 && tt < c.t1) dibujarCapa(x, c, tt);
  if (P.subs) Subs.dibujar(x, P.subs, W, H, tt);
}
let pedido = 0; const pedir = () => { if (!pedido && vivo) pedido = requestAnimationFrame(() => { pedido = 0; if (!anda) cuadro(); }); };
let quieto = 0;
function cuadro() {
  const tt = vistaT ?? Math.min(t, Math.max(0, Ti.total - 1 / 60)), bien = sincronizar(tt), cv = $('lienzo'); if (!cv) return true;
  $('gira').hidden = bien || !P.clips.length; if (bien) quieto = 0; else quieto ||= performance.now();
  if (bien || performance.now() - quieto > 350) dibujar(cv.getContext('2d'), tt);
  cajaSel(tt); $('reloj').innerHTML = `${reloj(tt < 0.05 ? 0 : t)} <span>/ ${reloj(Ti.total)}</span>`; puntoKf(); return bien;
}
function medirVisor() { const v = $('visor'), cv = $('lienzo'); if (!cv) return; const k = Math.min(v.clientWidth / W, v.clientHeight / H); if (cv.width !== W) cv.width = W; if (cv.height !== H) cv.height = H; cv.style.width = `${W * k}px`; cv.style.height = `${H * k}px`; pedir(); }
const escalaV = () => $('lienzo').clientWidth / W || 1;
function cajaSel(tt) {
  const o = obj(), b = $('caja'); let d = null;
  if (o && !anda && sel.k === 'capa' && tt >= o.t0 && tt < o.t1) d = medidaCapa(o, tt);
  if (o && !anda && sel.k === 'clip') { const f = Ti.filas[iClip(o.id)]; if (f && MED[o.m] && tt >= f.t0 && tt <= f.t1) { const e = M.estado(o, f.dur), u = tt - f.t0, q = M.encajar(o, MED[o.m], W, H), z = e.z.v(u); d = { x: W / 2 + W * e.x.v(u), y: H / 2 + H * e.y.v(u), w: q.w * z, h: q.h * z, ang: e.ang.v(u) }; } }
  b.hidden = $('asa').hidden = !d; if (!d) return; const k = escalaV(), v = $('lienzo'), w = Math.max(24, d.w * k), h = Math.max(24, d.h * k); b.className = sel.k; b.style.width = `${w}px`; b.style.height = `${h}px`; b.style.transform = `translate(${v.offsetLeft + d.x * k - w / 2}px,${v.offsetTop + d.y * k - h / 2}px) rotate(${d.ang}rad)`;
  const cs = Math.cos(d.ang), sn = Math.sin(d.ang), s = $('visor'), ax = v.offsetLeft + d.x * k + (w * cs - h * sn) / 2, ay = v.offsetTop + d.y * k + (w * sn + h * cs) / 2; // siempre a la vista, aunque la esquina quede fuera
  $('asa').style.transform = `translate(${lim(ax, 18, s.clientWidth - 18)}px,${lim(ay, 18, s.clientHeight - 18)}px)`;
}

/* ---------- Reproducir ---------- */
let ultimo = 0;
function paso(ahora) {
  if (!anda) return; const dt = Math.min(0.1, (ahora - ultimo) / 1000); ultimo = ahora;
  if (cuadro() || performance.now() - quieto > 6000) t += dt;
  if (t >= Ti.total) { t = Ti.total; pausar(); if (grabando) pararGrabar(); } moverLinea(); requestAnimationFrame(paso);
}
function andar() {
  if (anda || !P.clips.length) return; if (t >= Ti.total - 0.05) t = 0;
  try { ctxA ||= new (window.AudioContext || window.webkitAudioContext)(); ctxA.resume(); } catch {}
  callar(); anda = true; vistaT = null; quieto = 0; ultimo = performance.now(); $('ver').innerHTML = ic('pausa'); $('ver').ariaLabel = 'Pausar'; requestAnimationFrame(paso);
}
function pausar() { if (!anda) return; anda = false; for (const r of reps.values()) r.e.pause(); if ($('ver')) { $('ver').innerHTML = ic('play'); $('ver').ariaLabel = 'Reproducir'; } pedir(); }
function irA(x) { t = lim(x, 0, Ti.total); moverLinea(); pedir(); }

/* ---------- Línea de tiempo ---------- */
const piezas = new Map(); let mitad = 180, esperado = 0, arrastre = null;
const moverLinea = () => { const l = $('linea'); esperado = t * pps; l.scrollLeft = esperado; esperado = l.scrollLeft; };
const X = s => mitad + s * pps;
function pieza(clave, cls, izq, an, arriba, alto) {
  let e = piezas.get(clave); if (!e) { e = document.createElement(cls.startsWith('un') || clave === 'mas' ? 'button' : 'div'); $('pistas').append(e); piezas.set(clave, e); }
  if (e.className !== cls) e.className = cls; e.style.left = `${izq}px`; if (an) e.style.width = `${Math.max(4, an)}px`; e.style.top = `${arriba}px`; if (alto) e.style.height = `${alto}px`; e.dataset.v = vuelta; return e;
}
let vuelta = 0;
function carriles(l, tramo) { const f = []; return l.map(o => { const [a, b] = tramo(o); let i = f.findIndex(x => x <= a + 0.01); if (i < 0) i = f.push(0) - 1; f[i] = b; return i; }); }
function linea() {
  const L = $('linea'); if (!L) return; vuelta++; mitad = L.clientWidth / 2; const p = $('pistas'), on = id => (sel?.id === id ? ' on' : ''), puntos = o => (o.kf || []).map(k => `<i class="kf" style="left:${k.t * pps}px"></i>`).join('');
  const adentro = (e, html, firma) => { if (e.firma !== firma) { e.firma = firma; e.innerHTML = `${html}<span class="a l" data-lado="l"></span><span class="a r" data-lado="r"></span>`; } };
  P.clips.forEach((c, i) => {
    const f = Ti.filas[i], s = Ti.filas[i + 1], a = f.t0 + f.td / 2, b = f.t1 - (s?.td || 0) / 2, m = MED[c.m], e = pieza(c.id, `it clip${on(c.id)}`, X(a) + 1, (b - a) * pps - 2, 28, 58); e.dataset.k = 'clip'; e.dataset.id = c.id;
    let tira = ''; const nota = [c.vel !== 1 && `${dec(c.vel, 2)}×`, (c.mudo || !c.vol) && m?.audio && 'sin sonido', dec(f.dur) + ' s'].filter(Boolean).join(' · ');
    if (m?.estado === 'listo') {
      const an = m.ancho && m.alto ? lim(58 * m.ancho / m.alto, 24, 120) : 58, n = Math.min(40, Math.ceil((b - a) * pps / an)), real = 58 * (m.ancho || 1) / (m.alto || 1);
      if (arrastre?.id !== c.id || !e.firma) for (let j = 0; j < n; j++) { if (m.tipo === 'imagen') { tira += `<i style="width:${an}px;background-image:url(${mira({ ...m, id: c.m })});background-size:cover;background-position:center"></i>`; continue; } const q = lim(Math.floor((c.ini + (a - f.t0 + (j + 0.5) * an / pps) * c.vel) / m.dur * m.tira), 0, m.tira - 1); tira += `<i style="width:${an}px;background-image:url(api/tira/${c.m});background-size:${real * m.tira}px 58px;background-position:${-(q * real + (real - an) / 2)}px 0"></i>`; }
    }
    if (arrastre?.id === c.id && e.firma) e.querySelector('.n').textContent = nota; else adentro(e, `<div>${tira}</div><span class="n">${nota}</span>${puntos(c)}`, `${tira}|${nota}|${JSON.stringify(c.kf)}|${pps}`);
    if (i) { const u = pieza(`u${c.id}`, `un${f.d ? ' si' : ''}`, X(a) - 15, 0, 42); u.dataset.un = c.id; u.ariaLabel = `Transición antes del clip ${i + 1}`; if (!u.firstChild) u.innerHTML = ic('tr'); }
  });
  let y = 94;
  if (P.subs?.frases.length) { P.subs.frases.forEach((f, i) => { if (f.t0 >= Ti.total) return; const e = pieza(`s${i}`, 'sf', X(f.t0) + 1, (Math.min(f.t1, Ti.total) - f.t0) * pps - 2, y, 24), n = Subs.texto(f); e.dataset.a = 'frase'; e.dataset.i = i; if (e.textContent !== n) e.textContent = n; }); y += 29; }
  const cc = carriles(P.capas, c => [c.t0, c.t1]), alto = 30;
  P.capas.forEach((c, i) => {
    const e = pieza(c.id, `it ${c.tipo}${on(c.id)}`, X(c.t0), (c.t1 - c.t0) * pps, y + cc[i] * (alto + 4), alto); e.dataset.k = 'capa'; e.dataset.id = c.id; const n = c.tipo === 'texto' ? c.txt || 'Texto' : c.tipo === 'censura' ? 'Censura' : MED[c.m]?.nombre || 'Archivo'; adentro(e, `<span class="n">${esc(n.slice(0, 60))}</span>${puntos(c)}`, `${n}|${JSON.stringify(c.kf)}|${pps}`);
  });
  y += (P.capas.length ? Math.max(...cc) + 1 : 0) * (alto + 4); const ca = carriles(P.audios, a => tramoDe('audio', a));
  P.audios.forEach((a, i) => {
    const m = MED[a.m], d = (a.fin - a.ini) / a.vel, e = pieza(a.id, `it audio${on(a.id)}`, X(a.t0), d * pps, y + ca[i] * 38, 34); e.dataset.k = 'audio'; e.dataset.id = a.id; adentro(e, `${m?.onda ? `<span class="o" style="background-image:url(api/onda/${a.m})"></span>` : ''}<span class="n">${esc((m?.nombre || 'Sonido').slice(0, 60))}</span>`, `${a.m}${m?.nombre}${m?.onda}`);
    const o = e.querySelector('.o'); if (o && m) { o.style.backgroundSize = `${m.dur / a.vel * pps}px 100%`; o.style.backgroundPosition = `${-a.ini / a.vel * pps}px 0`; }
  });
  y += (P.audios.length ? Math.max(...ca) + 1 : 0) * 38; const mas = pieza('mas', '', X(Ti.total) + 34, 0, 33); mas.id = 'mas'; mas.dataset.a = 'h:video'; mas.ariaLabel = 'Añadir video o foto'; if (!mas.firstChild) mas.innerHTML = ic('mas'); mas.hidden = !P.clips.length;
  for (const [k, e] of piezas) if (+e.dataset.v !== vuelta) { e.remove(); piezas.delete(k); }
  const paso = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find(s => s * pps >= 62) || 300; let r = ''; for (let s = 0; s <= Math.max(Ti.total, 10) + paso && r.length < 60000; s += paso) r += `<span style="left:${X(s)}px">${s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} s`.replace('.', ',')}</span><i style="left:${X(s + paso / 2)}px"></i>`;
  $('regla').innerHTML = r; p.style.width = `${mitad * 2 + Ti.total * pps}px`; p.style.height = `${y + 8}px`; $('regla').style.width = p.style.width; if (!arrastre && !anda) moverLinea();
}
function zoomLinea(n) { pps = lim(n, 3, 400); linea(); moverLinea(); }
// Bordes a los que se pegan las cosas al moverlas
function iman(x, salvo) { let r = x, d = 9 / pps; const b = [0, t, Ti.total, ...Ti.filas.map(f => f.t0), ...P.capas.filter(c => c.id !== salvo).flatMap(c => [c.t0, c.t1])]; for (const q of b) if (Math.abs(q - x) < d) { d = Math.abs(q - x); r = q; } return r; }
function tomar(e) {
  const it = e.target.closest('.it'), lado = e.target.closest('.a')?.dataset.lado; if (!it || sel?.id !== it.dataset.id || (!lado && sel.k === 'clip') || e.button) return; const o = obj(); if (!o) return; pausar(); e.preventDefault();
  arrastre = { id: o.id, k: sel.k, lado, x0: e.clientX, o: copia(o), movio: false, scroll: $('linea').scrollLeft, t, p: e.pointerId };
}
function arrastrar(e) {
  const a = arrastre; if (!a || e.pointerId !== a.p) return; const dx = e.clientX - a.x0; if (!a.movio && Math.abs(dx) < 4) return; a.movio = true; const o = obj(), v = a.o, d = dx / pps, m = MED[o.m], foto = !m || m.tipo === 'imagen', min = 0.1;
  if (a.k === 'clip') {
    if (a.lado === 'r') { o.fin = lim(v.fin + d * v.vel, v.ini + min * v.vel, foto ? 600 : m.dur); recalcular(); const f = Ti.filas[iClip(o.id)]; vistaT = f.t1 - 0.04; }
    else { if (foto) o.fin = lim(v.fin - d, min, 600); else o.ini = lim(v.ini + d * v.vel, 0, v.fin - min * v.vel); recalcular(); const f = Ti.filas[iClip(o.id)]; vistaT = f.t0 + f.td; $('linea').scrollLeft = a.scroll - ((v.fin - v.ini) - (o.fin - o.ini)) / v.vel * pps; }
  } else if (a.k === 'capa') {
    const video = o.tipo === 'medio' && !foto;
    if (!a.lado) { const l = v.t1 - v.t0; let n = iman(v.t0 + d, o.id); if (n === v.t0 + d) { const q = iman(v.t1 + d, o.id); n = q - l; } o.t0 = Math.max(0, n); o.t1 = o.t0 + l; }
    else if (a.lado === 'r') { o.t1 = Math.max(o.t0 + min, iman(v.t1 + d, o.id)); if (video) { o.t1 = Math.min(o.t1, o.t0 + (m.dur - o.ini) / o.vel); o.fin = o.ini + (o.t1 - o.t0) * o.vel; } }
    else { let n = lim(iman(v.t0 + d, o.id), 0, v.t1 - min); if (video) { n = Math.max(n, v.t0 - v.ini / v.vel); o.ini = v.ini + (n - v.t0) * v.vel; } o.t0 = n; o.kf = v.kf.map(k => ({ ...k, t: Math.max(0, k.t - (n - v.t0)) })); }
    vistaT = a.lado === 'r' ? o.t1 - 0.04 : a.lado ? o.t0 : null;
  } else {
    if (!a.lado) o.t0 = Math.max(0, iman(v.t0 + d, o.id)); else if (a.lado === 'r') { const f = iman(v.t0 + (v.fin - v.ini) / v.vel + d, o.id); o.fin = lim(v.ini + (f - v.t0) * v.vel, v.ini + min, m.dur); }
    else { const n = lim(iman(v.t0 + d, o.id), Math.max(0, v.t0 - v.ini / v.vel), v.t0 + (v.fin - v.ini) / v.vel - min); o.ini = v.ini + (n - v.t0) * v.vel; o.t0 = n; }
  }
  linea(); pedir();
}
function terminarArrastre() { const a = arrastre; if (!a) return; arrastre = null; const antes = vistaT; vistaT = null; if (!a.movio) return; if (a.k === 'clip') { recalcular(); const f = Ti.filas[iClip(a.id)]; t = a.lado === 'l' ? f.t0 + f.td : lim(a.t, 0, Ti.total); if (a.lado === 'r' && a.t > f.t1) t = Math.max(0, antes); } hecho(); }

/* ---------- Mover en el visor ---------- */
// Si hay puntos de animación, mover algo cambia (o crea) el punto de ese momento
const local = o => { const [a, b] = tramoDe(sel.k, o); return lim(t - a, 0, b - a); };
const puntoEn = o => o.kf?.find(k => Math.abs(k.t - local(o)) < 0.09);
function lugarDe(o) { if (!o.kf?.length) return { x: o.x, y: o.y, z: o.z, ang: o.ang }; const e = M.estado({ ...o, mov: '', ent: '', sal: '', bucle: '' }, 1e6), u = local(o); return { x: e.x.v(u), y: e.y.v(u), z: e.z.v(u), ang: e.ang.v(u) * 180 / Math.PI }; }
function ponerLugar(o, v) { if (!o.kf?.length) return Object.assign(o, v); let k = puntoEn(o); if (!k) { k = { t: local(o), ...lugarDe(o) }; o.kf.push(k); o.kf.sort((a, b) => a.t - b.t); } Object.assign(k, v); }
function puntoKf() { const b = $('kf'), o = obj(); if (!b) return; const s = o && sel.k !== 'audio'; b.hidden = !s; if (s) { const hay = !!puntoEn(o); b.style.color = hay ? 'var(--main)' : ''; b.firstElementChild.style.fill = hay ? 'currentColor' : 'none'; b.ariaLabel = hay ? 'Quitar punto de animación' : 'Poner punto de animación'; } }
const dedos = new Map(); let gesto = null, dibujo = null, rc = null;
const enCuadro = e => { const r = $('lienzo').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
function tocar(e) {
  if (!P.clips.length || e.target.closest('#vacio')) return; if (dibujo) return trazo(e, 'baja'); pausar(); $('visor').setPointerCapture(e.pointerId); dedos.set(e.pointerId, enCuadro(e)); const [x, y] = enCuadro(e), asa = !!e.target.closest('#asa');
  if (dedos.size === 1) {
    let toco = null; if (!asa) for (const c of [...P.capas].reverse()) if (t >= c.t0 && t < c.t1) { const d = medidaCapa(c, t), dx = x - d.x, dy = y - d.y, cs = Math.cos(-d.ang), sn = Math.sin(-d.ang), m = 10; if (Math.abs(dx * cs - dy * sn) < d.w / 2 + m && Math.abs(dx * sn + dy * cs) < d.h / 2 + m) { toco = c; if (sel?.id === c.id) break; if (!P.capas.some(q => q.id === sel?.id)) break; } }
    if (toco && sel?.id !== toco.id) elegir('capa', toco.id); gesto = { asa, toco, movio: false };
  }
  empezarGesto();
}
function empezarGesto() { const o = obj(); if (!gesto) return; Object.assign(gesto, { o, v: o && sel.k !== 'audio' && lugarDe(o), cen: o && copia({ w: o.w ?? 0, h: o.h ?? 0 }), d: [...dedos.values()].map(q => [...q]) }); }
function mover(e) {
  if (dibujo) return trazo(e, 'mueve'); if (!dedos.has(e.pointerId)) return; dedos.set(e.pointerId, enCuadro(e)); const g = gesto, o = g?.o; if (!o || !g.v) return; const d = [...dedos.values()], a = g.d;
  if (!g.movio && Math.hypot(d[0][0] - a[0][0], d[0][1] - a[0][1]) < 4 && d.length < 2) return; if (d.length < 2 && !g.asa && !g.toco && sel.k !== 'clip') return; g.movio = true;
  let { x, y, z, ang } = g.v; const cx = W / 2 + W * x, cy = H / 2 + H * y, giro = (p, q) => Math.atan2(p[1] - q[1], p[0] - q[0]) * 180 / Math.PI, lejos = (p, q) => Math.max(4, Math.hypot(p[0] - q[0], p[1] - q[1]));
  if (o.tipo === 'censura' && (g.asa || d.length > 1)) { const k = d.length > 1 ? [lejos(d[0], d[1]) / lejos(a[0], a[1])] : null; o.w = lim(k ? g.cen.w * k[0] : Math.abs(d[0][0] - cx) * 2 / W, 0.03, 1); o.h = lim(k ? g.cen.h * k[0] : Math.abs(d[0][1] - cy) * 2 / H, 0.03, 1); pedir(); return; }
  if (g.asa) { const c = [cx, cy]; z *= lejos(d[0], c) / lejos(a[0], c); ang += giro(d[0], c) - giro(a[0], c); } else if (d.length > 1) { z *= lejos(d[0], d[1]) / lejos(a[0], a[1]); ang += giro(d[0], d[1]) - giro(a[0], a[1]); x += (d[0][0] + d[1][0] - a[0][0] - a[1][0]) / 2 / W; y += (d[0][1] + d[1][1] - a[0][1] - a[1][1]) / 2 / H; } else { x += (d[0][0] - a[0][0]) / W; y += (d[0][1] - a[0][1]) / H; }
  const q = Math.round(ang / 90) * 90; if (Math.abs(ang - q) < 5) ang = q; $('gx').hidden = Math.abs(x) > 0.018; $('gy').hidden = Math.abs(y) > 0.018; if (!$('gx').hidden) x = 0; if (!$('gy').hidden) y = 0;
  ponerLugar(o, { x: lim(x, -1.5, 1.5), y: lim(y, -1.5, 1.5), z: lim(z, 0.05, 5), ang }); pedir();
}
function soltarDedo(e) {
  if (dibujo) return trazo(e, 'sube'); if (!dedos.delete(e.pointerId)) return; $('gx').hidden = $('gy').hidden = true; const g = gesto; if (dedos.size) { empezarGesto(); return; } gesto = null; if (g?.movio) return hecho();
  if (g && !g.toco && !g.asa && e.type === 'pointerup') { const i = clipEn(t); if (sel) elegir(null); else if (i >= 0) elegir('clip', P.clips[i].id); }
}

/* ---------- Herramientas ---------- */
const H_NADA = [['h:video', 'video', 'Video o foto'], ['h:musica', 'nota', 'Música'], ['grabar', 'mic', 'Grabar voz'], ['h:leer', 'voz', 'Voces'], ['h:subs', 'cc', 'Subtítulos'], ['texto', 'txt', 'Texto'], ['h:stickers', 'sticker', 'Stickers'], ['h:encima', 'capas', 'Encima'], ['dibujar', 'lapiz', 'Dibujar'], ['censura', 'tapa', 'Censurar'], ['h:formato', 'marco', 'Formato'], ['h:fondo', 'gota', 'Fondo'], ['h:ia', 'ia', 'Pedir a la IA'], ['h:archivos', 'caja', 'Mis archivos'], ['salir', 'salir', 'Salir']];
const REC = ['recortar', 'recorta', 'Recortar'], PAR = ['h:parte', 'parte', 'Parte'], DIV = ['dividir', 'corte', 'Dividir'], BOR = ['borrar', 'basura', 'Borrar', 'r'], DUP = ['duplicar', 'doble', 'Duplicar'], VEL = ['h:vel', 'rapido', 'Velocidad'], VOL = ['h:vol', 'son', 'Volumen'], VOZ = ['h:voz', 'voz', 'Voz'], TIE = ['h:tiempo', 'tiempo', 'Tiempo'], FIL = ['h:filtro', 'filtro', 'Filtros'], AJU = ['h:ajuste', 'ajuste', 'Ajustes'], EFE = ['h:fx', 'fx', 'Efectos'], CAM = ['cambiar', 'cambia', 'Reemplazar'], FRE = ['frente', 'sube', 'Al frente'], DET = ['detras', 'baja', 'Atrás'], OPA = ['h:op', 'op', 'Opacidad'], ANI = ['h:anim', 'mueve', 'Animación'];
function utiles() {
  const o = obj(), m = o && MED[o.m]; if (!o) return H_NADA; const vid = m?.tipo === 'video', son = m?.audio;
  if (sel.k === 'audio') return [PAR, DIV, BOR, DUP, VOL, VEL, VOZ, TIE, CAM]; if (sel.k === 'capa' && o.tipo === 'texto') return [['h:texto', 'lapiz', 'Escribir'], ['h:letra', 'txt', 'Letra'], ['h:estilo', 'gota', 'Estilo'], ANI, OPA, DIV, BOR, DUP, TIE, FRE, DET]; if (sel.k === 'capa' && o.tipo === 'censura') return [['h:censura', 'tapa', 'Tipo'], DIV, BOR, DUP, TIE, FRE, DET];
  if (sel.k === 'capa') return [DIV, REC, BOR, DUP, vid && PAR, vid && VEL, son && VOL, son && VOZ, ANI, ['h:forma', 'forma', 'Forma'], ['h:croma', 'croma', 'Quitar fondo'], OPA, FIL, AJU, EFE, ['girar', 'gira', 'Girar'], ['eh', 'eh', 'Espejo'], ['ev', 'ev', 'Voltear'], TIE, FRE, DET, ['aclip', 'baja', 'A la pista'], CAM].filter(Boolean);
  const i = iClip(o.id); return [DIV, REC, BOR, DUP, vid && PAR, vid && VEL, son && VOL, son && VOZ, FIL, AJU, EFE, ['h:mov', 'mueve', 'Movimiento'], i > 0 && ['h:tr', 'tr', 'Transición'], ['encajar', 'ajusta', o.enc === 'llenar' ? 'Ver entero' : 'Llenar'], ['girar', 'gira', 'Girar'], ['eh', 'eh', 'Espejo'], ['ev', 'ev', 'Voltear'], vid && ['invertir', 'atras', 'Al revés'], vid && ['congelar', 'hielo', 'Congelar'], vid && ['estabilizar', 'firme', 'Estabilizar'], son && ['separar', 'separa', 'Separar audio'], TIE, i > 0 && ['izq', 'izq', 'Antes'], i < P.clips.length - 1 && ['der', 'der', 'Después'], P.clips.length > 1 && ['acapa', 'capas', 'Poner encima'], CAM, ['centrar', 'marco', 'Restablecer']].filter(Boolean);
}
let firmaBarra = '';
function barra() { if (rc) return barraRecorte(); const l = utiles(), html = (sel ? `<button class="h atras" data-a="soltar" aria-label="Terminar con este elemento">${ic('ok')}</button>` : '') + l.map(([a, i, n, c]) => `<button class="h ${c || ''}" data-a="${a}">${ic(i)}<span>${n}</span></button>`).join(''); const f = `${sel?.id}|${html}`; if (f === firmaBarra) return; const otro = firmaBarra.split('|')[0] !== String(sel?.id); firmaBarra = f; $('barra').innerHTML = html; if (otro) $('barra').scrollLeft = 0; }

const lee = (o, r) => r.split('.').reduce((q, k) => q?.[k], o), pon = (o, r, v) => { const k = r.split('.'), u = k.pop(); let q = o; for (const n of k) q = q[n] ||= {}; q[u] = v; };
const des = (n, r, a, b, s, v, f = 'pct') => `<label class="s"><span>${n}</span><output>${FMT[f](v)}</output><input type="range" data-p="${r}" data-f="${f}" min="${a}" max="${b}" step="${s}" value="${v}"></label>`;
const FMT = { pct: v => `${Math.round(v * 100)} %`, seg: v => `${dec(v)} s`, x: v => `${dec(v, 2)}×`, gr: v => `${Math.round(v)}°`, min: v => reloj(+v), alto: v => (Math.abs(v) < 0.03 ? 'Centro' : v < 0 ? 'Arriba' : 'Abajo') };
const ops = (r, l, v) => `<div class="op">${(Array.isArray(l) ? l : Object.entries(l)).map(([k, n]) => `<button data-op="${r}" data-v="${esc(k)}" class="${k === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const col = (r, v) => `<div class="op">${PALETA(v).map(c => `<button class="c ${c === v ? 'on' : ''}" data-op="${r}" data-v="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}<input type="color" data-p="${r}" value="${v}" aria-label="Otro color"></div>`;
const sw = (n, r, v, s = '') => `<label class="fi"><span>${n}${s && `<small>${s}</small>`}</span><input type="checkbox" class="sw" data-p="${r}" ${v ? 'checked' : ''}></label>`;
const TODOS = p => (sel?.k === 'clip' && P.clips.length > 1 ? `<button class="btn b" style="margin-top:10px;width:100%" data-a="todos" data-v="${p}">Aplicar a todos los clips</button>` : '');
const SEG = (n, r, v) => `<label><span class="l">${n}</span><input class="t" type="number" inputmode="decimal" step="0.1" min="0" data-num="${r}" value="${(+v).toFixed(2)}"></label>`;
const HOJAS = {
  vel: ['Velocidad', o => `${ops('vel', [['0.25', '0,25×'], ['0.5', '0,5×'], ['1', 'Normal'], ['1.5', '1,5×'], ['2', '2×'], ['4', '4×']].slice(sel.k === 'audio' ? 1 : 0, sel.k === 'audio' ? 5 : 6), o.vel)}${des('Velocidad', 'vel', sel.k === 'audio' ? 0.5 : 0.1, sel.k === 'audio' ? 2 : 10, 0.05, o.vel, 'x')}${TODOS('vel')}`],
  vol: ['Volumen', o => `${sw('Sonido', 'son', !o.mudo)}${des('Volumen', 'vol', 0, 3, 0.05, o.vol)}${des('Aparece poco a poco', 'fe', 0, 5, 0.1, o.fe, 'seg')}${des('Desaparece poco a poco', 'fs', 0, 5, 0.1, o.fs, 'seg')}${sel.k === 'audio' ? sw('Bajar cuando suene el video', 'bajar', o.bajar, 'La música cede cuando alguien habla. Se oye en la vista previa exacta.') : ''}${sw('Quitar ruido de fondo', 'ruido', o.ruido, 'Se oye en la vista previa exacta.')}${sw('Igualar el volumen de todo el video', '#nivelar', P.nivelar)}${TODOS('vol,mudo')}`],
  voz: ['Cambiar la voz', o => `${ops('voz', { '': 'Normal', ...M.VOCES }, o.voz)}${SOLO_FINAL.includes(o.voz) ? '<p class="l">Esta voz no se puede oír al editar. Pulsa Exportar y luego «Vista previa exacta».</p>' : ''}`],
  filtro: ['Filtros', o => `<div class="op m">${Object.entries({ '': 'Normal', ...M.FILTROS }).map(([k, n]) => `<button data-op="filtro" data-v="${k}" class="${k === o.filtro ? 'on' : ''}"><canvas width="84" height="84" data-mini="${k}"></canvas>${n}</button>`).join('')}</div>${o.filtro ? des('Fuerza', 'aj.fuerza', 0, 1, 0.01, o.aj.fuerza ?? 1) : ''}${TODOS('filtro,aj')}`],
  ajuste: ['Ajustes de color', o => `${[['Brillo', 'brillo'], ['Contraste', 'contraste'], ['Color', 'sat'], ['Calidez', 'temp'], ['Verde o magenta', 'tinte']].map(([n, k]) => des(n, `aj.${k}`, -1, 1, 0.01, o.aj[k] || 0)).join('')}${des('Cambiar los colores', 'aj.tono', -180, 180, 1, o.aj.tono || 0, 'gr')}<button class="btn b" data-a="limpiar" data-v="aj">Quitar ajustes</button>${TODOS('aj')}`],
  fx: ['Efectos', o => `${[['Desenfocar', 'borroso'], ['Nitidez', 'nitidez'], sel.k === 'clip' && ['Bordes oscuros', 'vineta'], ['Grano de película', 'grano'], ['Píxeles', 'pixel'], ['Glitch', 'glitch']].filter(Boolean).map(([n, k]) => des(n, `fx.${k}`, 0, 1, 0.01, o.fx[k] || 0)).join('')}<button class="btn b" data-a="limpiar" data-v="fx">Quitar efectos</button>${TODOS('fx')}`],
  mov: ['Movimiento', o => `${ops('mov', { '': 'Ninguno', ...M.MOVIMIENTOS }, o.mov)}<p class="l">Para moverlo a tu manera, usa el rombo que hay junto al reloj: pon un punto, avanza y mueve el video con los dedos.</p>${des('Zoom', '@z', 0.1, 5, 0.01, lugarDe(o).z)}${des('Giro', '@ang', -180, 180, 1, lugarDe(o).ang, 'gr')}${TODOS('mov')}`],
  tr: ['Transición', o => `${ops('tr.t', { '': 'Ninguna', ...M.TRANSICIONES }, o.tr?.t || '')}${o.tr ? des('Duración', 'tr.d', 0.1, 3, 0.1, o.tr.d, 'seg') : ''}${TODOS('tr')}`],
  anim: ['Animación', o => `<p class="l">Al aparecer</p>${ops('ent', { '': 'Nada', ...M.ENTRADAS }, o.ent)}<p class="l">Al irse</p>${ops('sal', { '': 'Nada', ...M.ENTRADAS }, o.sal)}<p class="l">Mientras se ve</p>${ops('bucle', { '': 'Quieto', ...M.BUCLES }, o.bucle)}<p class="l">Para moverlo a tu manera, usa el rombo que hay junto al reloj: pon un punto, avanza y muévelo con el dedo.</p>`],
  op: ['Opacidad', o => `${des('Opacidad', 'op', 0, 1, 0.01, o.op)}${des('Tamaño', '@z', 0.05, 5, 0.01, lugarDe(o).z)}${des('Giro', '@ang', -180, 180, 1, lugarDe(o).ang, 'gr')}`],
  forma: ['Forma', o => ops('forma', { '': 'Normal', redondo: 'Esquinas redondas', circulo: 'Círculo' }, o.forma)],
  croma: ['Quitar un color de fondo', o => `${sw('Quitar el fondo', 'croma', !!o.croma, 'Funciona con fondos de un solo color, como una pantalla verde.')}${o.croma ? `<p class="l">Color que se quita</p>${col('croma.c', o.croma.c)}<button class="btn b" data-a="gotero">Tomarlo del video</button>${des('Cuánto quita', 'croma.s', 0.01, 0.8, 0.01, o.croma.s)}${des('Suavizar el borde', 'croma.b', 0, 0.5, 0.01, o.croma.b)}` : ''}`],
  censura: ['Tapar una zona', o => `${ops('modo', { pixel: 'Píxeles', borroso: 'Borroso', color: 'Color' }, o.modo)}${o.modo === 'color' ? col('color', o.color) : ''}${des('Ancho', 'w', 0.03, 1, 0.01, o.w)}${des('Alto', 'h', 0.03, 1, 0.01, o.h)}<p class="l">Para que siga a alguien, usa el rombo que hay junto al reloj.</p>`],
  texto: ['Texto', o => `<textarea class="t" id="tx" data-p="txt" maxlength="500" placeholder="Escribe aquí" aria-label="Texto">${esc(o.txt)}</textarea>${ops('alin', { izq: 'Izquierda', centro: 'Centro', der: 'Derecha' }, o.alin)}`],
  letra: ['Letra', o => `<div class="op">${FUENTES.map(f => `<button data-op="fuente" data-v="${f}" class="${f === o.fuente ? 'on' : ''}" style="font-family:'${f}';font-weight:${PESO[f] || 400}">${f}</button>`).join('')}</div>${des('Tamaño', 'tam', 0.02, 0.4, 0.005, o.tam)}`],
  estilo: ['Estilo', o => `<p class="l">Color</p>${col('color', o.color)}${des('Borde', 'borde', 0, 1, 0.01, o.borde)}${o.borde ? col('colorB', o.colorB) : ''}${des('Fondo', 'fondo', 0, 1, 0.01, o.fondo)}${o.fondo ? col('colorF', o.colorF) : ''}${des('Sombra', 'sombra', 0, 1, 0.01, o.sombra)}`],
  parte: ['Qué parte se usa', o => { const m = MED[o.m]; largoParte = o.fin - o.ini; return `${des('Empieza en', '@parte', 0, +Math.max(0.1, m.dur - 0.3).toFixed(1), 0.1, o.ini, 'min')}${des('Cuánto dura', '@largo', 0.3, +m.dur.toFixed(1), 0.1, largoParte, 'min')}<p class="l">El archivo completo dura ${reloj(m.dur)}.</p><button class="btn b" style="width:100%;margin-top:8px" data-a="oir">Reproducir ese trozo</button>`; }],
  tiempo: ['Tiempo exacto', o => { const m = MED[o.m], foto = !m || m.tipo === 'imagen'; return sel.k === 'capa' ? `<div class="dos">${SEG('Empieza (s)', 't0', o.t0)}${SEG('Termina (s)', 't1', o.t1)}</div>` : `<div class="dos">${foto ? SEG('Cuánto dura (s)', 'fin', o.fin) : SEG('Desde (s del archivo)', 'ini', o.ini) + SEG('Hasta (s del archivo)', 'fin', o.fin)}${sel.k === 'audio' ? SEG('Empieza en el video (s)', 't0', o.t0) : ''}</div>${foto ? '' : `<p class="l">El archivo dura ${dec(m.dur, 2)} s.</p>`}`; }],
  formato: ['Formato del video', () => ops('#formato', { original: 'Como el primer clip', '9:16': '9:16 Estado, TikTok', '1:1': '1:1 Cuadrado', '4:5': '4:5', '3:4': '3:4', '4:3': '4:3', '16:9': '16:9 YouTube' }, P.formato)],
  fondo: ['Fondo', () => `<p class="l">Lo que se ve cuando un clip no llena el cuadro.</p>${ops('#fondo.tipo', { borroso: 'El video borroso', color: 'Un color' }, P.fondo.tipo)}${P.fondo.tipo === 'color' ? col('#fondo.color', P.fondo.color) : ''}`],
  musica: ['Música', () => buscador('musica', 'Canción, artista o enlace de YouTube', 'audio', 'Elegir de mi teléfono', `Sonará desde donde está la aguja (${reloj(t)}).`)],
  video: ['Añadir video o foto', () => buscador('video', 'Buscar un video o pegar un enlace', 'video', 'Elegir de la galería', 'O búscalo en YouTube:')],
  stickers: ['Stickers', () => hojaStickers()],
  leer: ['Voces del P-Club', () => hojaVoces()],
  subs: ['Subtítulos', () => hojaSubs()],
  encima: ['Poner encima', () => buscador('encima', 'Buscar un video o pegar un enlace', 'encima', 'Elegir de la galería', `Aparecerá desde donde está la aguja (${reloj(t)}). O búscalo en YouTube:`)],
  ia: ['Pedir a la IA', () => `<textarea class="t" id="iat" maxlength="500" placeholder="Ej.: quita del segundo 3 al 5, ponlo en blanco y negro y agrega «Fin» en los últimos 2 segundos" aria-label="Qué quieres hacer"></textarea><button class="btn" style="margin-top:10px;width:100%" data-a="ia">Hacer los cambios</button><p class="l">Corta, cambia velocidad, color, voz, textos y transiciones. No ve ni oye tu video. Si no te gusta, pulsa deshacer.</p>`],
  archivos: ['Mis archivos', () => { const l = Object.values(MED).filter(m => !m.oculto); return `<button class="btn b" style="width:100%" data-a="subirarch">Subir archivos</button><div class="arch">${l.map(m => `<div><button class="v" data-a="usar" data-v="${m.id}" aria-label="Usar ${esc(m.nombre)}" ${m.estado === 'listo' ? '' : 'disabled'} style="${m.estado !== 'listo' ? '' : m.tipo === 'imagen' ? `background-image:url(${mira(m)})` : m.tira ? `background-image:url(api/tira/${m.id});background-size:${74 * m.tira * m.ancho / m.alto}px 74px;background-position:0 0` : ''}">${m.estado === 'error' ? 'No sirve' : m.estado !== 'listo' ? 'Espera…' : m.tipo === 'audio' ? ic('nota') : ''}</button><div class="p"><span>${esc(m.nombre)}</span><button class="ib" data-a="quitararch" data-v="${m.id}" aria-label="Quitar ${esc(m.nombre)}">${ic('x')}</button></div></div>`).join('') || '<p class="l">Todavía no has subido nada.</p>'}</div>`; }],
};
const SIN_SEL = ['formato', 'fondo', 'ia', 'archivos', 'musica']; const YT = Object.fromEntries(['musica', 'video', 'encima'].map(k => [k, { q: '', l: null, va: false }]));
SIN_SEL.push('video', 'encima', 'stickers', 'leer', 'subs');
function buscador(k, ayuda, archivo, boton, nota) {
  const s = YT[k], musica = k === 'musica', propio = `<button class="btn ${musica ? 'b' : ''}" style="width:100%;margin-top:10px" data-a="${archivo}">${boton}</button>`;
  return `${musica ? '' : `${propio}<p class="l">${nota}</p>`}<form id="fm" style="display:flex;gap:8px;padding-top:6px"><input class="t" id="mus" type="search" enterkeyhint="search" maxlength="200" placeholder="${ayuda}" aria-label="Buscar en YouTube" value="${esc(s.q)}"><button class="btn b" ${s.va ? 'disabled' : ''}>Buscar</button></form>${s.va ? '<p class="l">Buscando…</p>' : s.l ? s.l.map((c, i) => (musica ? `<div class="can" data-oye="${c.id}"><button class="ib" data-a="oye" data-v="${i}"></button><button class="eli" data-a="yt" data-v="${i}" aria-label="Usar ${esc(c.titulo)}">` : `<button class="can" data-a="yt" data-v="${i}"><img src="api/mini/${c.id}" alt="" loading="lazy">`) + `<span><b>${esc(c.titulo)}</b><small>${esc(c.autor)} · ${Math.floor(c.dur / 60)}:${String(c.dur % 60).padStart(2, '0')}</small></span>${ic('mas')}</button>${musica ? '<input type="range" min="0" step="0.1" value="0" aria-label="Punto de la canción" hidden></div>' : ''}`).join('') || '<p class="l">No encontré nada. Prueba con otras palabras.</p>' : musica ? `<p class="l">${nota}</p>` : ''}${musica ? propio : ''}`;
}
// Escuchar una canción antes de elegirla
const OYE = new Audio(); let oyendo = null, oyeCarga = false;
function pintarOye() {
  for (const f of document.querySelectorAll('[data-oye]')) {
    const es = f.dataset.oye === oyendo, b = f.firstElementChild, r = f.lastElementChild; b.innerHTML = es && oyeCarga ? '<i class="espera"></i>' : ic(es ? 'pausa' : 'play'); b.ariaLabel = es ? (oyeCarga ? 'Cargando' : 'Parar') : 'Escuchar';
    r.hidden = !es || oyeCarga; if (es && !oyeCarga) { r.max = OYE.duration || 1; if (!r.matches(':active')) r.value = OYE.currentTime; }
  }
}
function callar() { if (!oyendo) return; oyendo = null; oyeCarga = false; OYE.pause(); OYE.removeAttribute('src'); pintarOye(); }
async function escuchar(id) {
  if (oyendo === id) return callar(); callar(); pausar(); oyendo = id; oyeCarga = true; pintarOye();
  try { await api('api/oir', { id }); if (oyendo !== id) return; OYE.src = `api/oir/${id}`; await OYE.play(); if (oyendo === id) { oyeCarga = false; pintarOye(); } }
  catch (e) { if (oyendo !== id) return; callar(); if (e.name === 'NotAllowedError') decir('Ya está lista: toca otra vez para escucharla'); else falla(e instanceof DOMException ? Error('No se pudo escuchar. Prueba con otra versión.') : e); }
}
OYE.ontimeupdate = OYE.onloadedmetadata = pintarOye; OYE.onended = callar;
document.addEventListener('visibilitychange', () => { if (document.hidden) callar(); });
async function buscarYT() {
  const k = hojaActual, s = YT[k], q = $('mus').value.trim(); if (!s || !q || s.va) return; callar(); Object.assign(s, { q, va: true, l: null }); $('mus').blur(); abrirHoja(k);
  try { s.l = (await api('api/buscar', { texto: q })).videos; } catch (e) { falla(e); } s.va = false; if (hojaActual === k) abrirHoja(k);
}
// Stickers: se busca en StickerLy o en Telegram, se abre un pack y se toca el que se quiere
const ST = { donde: 'ly', ly: { q: '', l: null, va: false, pack: null }, tg: { q: '', l: null, va: false, pack: null } };
function hojaStickers() {
  const s = ST[ST.donde], p = s.pack, fuentes = `<div class="op">${[['ly', 'StickerLy'], ['tg', 'Telegram']].map(([v, n]) => `<button data-a="stdonde" data-v="${v}" class="${v === ST.donde ? 'on' : ''}" aria-pressed="${v === ST.donde}">${n}</button>`).join('')}</div>`;
  if (p) return `${fuentes}<button class="btn b" style="width:100%" data-a="stvolver">← Volver a los packs</button>${p.va ? '<p class="l">Abriendo el pack…</p>' : `<p class="l">${esc(p.nombre)} · toca el que quieras</p><div class="stks">${p.l.map((a, i) => `<button data-a="stponer" data-v="${i}" aria-label="Sticker ${i + 1}${a ? ', animado' : ''}"><img src="api/sticker/${ST.donde}/${p.codigo}/${i}" alt="" loading="lazy">${a ? ic('play') : ''}</button>`).join('')}</div>`}`;
  return `${fuentes}<form id="fst" style="display:flex;gap:8px"><input class="t" id="sq" type="search" enterkeyhint="search" maxlength="120" placeholder="Buscar en ${ST.donde === 'ly' ? 'StickerLy' : 'Telegram'}" aria-label="Buscar stickers" value="${esc(s.q)}"><button class="btn b" ${s.va ? 'disabled' : ''}>Buscar</button></form>${s.va ? '<p class="l">Buscando…</p>' : s.l ? s.l.map((x, i) => `<button class="can" data-a="stpack" data-v="${i}"><span><b>${esc(x.nombre)}</b><small>${x.n ? `${x.n} stickers` : 'Pack'}${x.animado ? ' animados' : ''}${x.autor ? ` · ${esc(x.autor)}` : ''}</small></span>${ic('sticker')}</button>`).join('') || '<p class="l">No encontré packs. Prueba con otras palabras.</p>' : `<p class="l">El sticker aparecerá desde donde está la aguja (${reloj(t)}).</p>`}`;
}
const verStickers = arriba => { if (hojaActual !== 'stickers') return; abrirHoja('stickers'); if (arriba) $('hc').scrollTop = 0; };
async function buscarStickers() {
  const donde = ST.donde, s = ST[donde], q = $('sq').value.trim(); if (!q || s.va) return; Object.assign(s, { q, va: true, l: null }); $('sq').blur(); verStickers(true);
  try { s.l = (await api('api/stickers', { donde, texto: q })).packs; } catch (e) { falla(e); } s.va = false; if (ST.donde === donde) verStickers(true);
}
async function abrirPack(i) {
  const donde = ST.donde, s = ST[donde], c = s.l[i], p = s.pack = { codigo: c.codigo, nombre: c.nombre, l: [], va: true }; s.alto = $('hc').scrollTop; verStickers(true);
  try { const r = await api('api/pack', { donde, codigo: c.codigo }); Object.assign(p, { nombre: r.nombre, l: r.stickers, va: false }); } catch (e) { falla(e); if (s.pack === p) s.pack = null; } if (ST.donde === donde) verStickers();
}
async function ponerSticker(n) {
  const donde = ST.donde, p = ST[donde].pack, x0 = t; cerrarHoja(); decir('Trayendo el sticker…');
  try { const { id } = await api('api/sticker', { donde, codigo: p.codigo, n }); MED[id] = { id, nombre: p.nombre, estado: 'preparando' }; carga(); await listo(id); meter(id, 'sticker', null, x0); decir('Sticker puesto. Muévelo con el dedo y estira su barra para que dure más.'); } catch (e) { falla(e); }
}
document.addEventListener('error', e => { if (e.target.matches?.('.stks img')) e.target.parentElement.hidden = true; }, true);
/* ---- Voces: escriben y un personaje lo dice ---- */
const VO = { v: '', e: '', txt: '', va: false };
function hojaVoces() {
  const l = INFO.voces || []; if (!l.length) return '<p class="l">Ahora mismo no hay voces disponibles.</p>'; if (!l.some(x => x.v === VO.v)) VO.v = l[0].v;
  const chip = (k, v, n) => `<button data-a="voz1" data-k="${k}" data-v="${v}" class="${VO[k] === v ? 'on' : ''}">${esc(n)}</button>`;
  return `<form id="fvo"><textarea class="t" id="vtx" maxlength="500" placeholder="¿Qué quieres que diga?" aria-label="Qué quieres que diga">${esc(VO.txt)}</textarea><p class="l">Quién lo dice</p><div class="op">${l.map(x => chip('v', x.v, x.n)).join('')}</div>${VO.v === 'loquendo' ? '' : `<p class="l">Cómo lo dice</p><div class="op">${[['', 'Automático'], ['normal', 'Normal'], ['feliz', 'Feliz'], ['triste', 'Triste'], ['sorprendida', 'Sorpresa'], ['asustada', 'Susto'], ['enojada', 'Enojo']].map(([v, n]) => chip('e', v, n)).join('')}</div>`}<button class="btn" style="width:100%;margin-top:10px" ${VO.va ? 'disabled' : ''}>${VO.va ? 'Grabando la voz…' : 'Crear la voz'}</button></form><p class="l">Sonará desde donde está la aguja (${reloj(t)}).</p>`;
}
async function crearVoz() {
  VO.txt = $('vtx').value; if (!VO.txt.trim() || VO.va) return; const x0 = t; VO.va = true; abrirHoja('leer'); const quien = INFO.voces.find(x => x.v === VO.v).n;
  try { const { id } = await api('api/voz', { voz: VO.v, texto: VO.txt, emocion: VO.v === 'loquendo' ? 'normal' : VO.e }); MED[id] = { id, nombre: quien, estado: 'preparando' }; carga(); await listo(id); VO.va = false; VO.txt = ''; meter(id, 'audio', null, x0); const o = obj(); if (o?.m === id) { o.fin = MED[id].dur; hecho(); verTramo(o.t0, Math.min(Ti.total, o.t0 + o.fin)); } decir(`${quien} ya está en tu video`); } catch (e) { falla(e); } VO.va = false; if (hojaActual === 'leer') abrirHoja('leer');
}
/* ---- Subtítulos ---- */
const SB = { que: '', va: false, ver: 'estilo' }; let muestraT = null;
const MUESTRA = { t0: 0, t1: 2.3, p: ['Así', 'se', 'ven'].map((w, i) => ({ w, a: i * 0.5, b: i * 0.5 + 0.42 })) };
function hojaSubs() {
  const s = P.subs, chip = (a, v, n, on) => `<button data-a="${a}" data-v="${v}" class="${on ? 'on' : ''}">${n}</button>`, suena = l => l.some(x => MED[x.m]?.audio && !x.mudo), qv = suena(P.clips) || suena(P.capas), qs = suena(P.audios);
  if (SB.va) return '<p class="l">Escuchando tu video y escribiendo lo que dicen…</p><div class="pr"><i class="anda"></i></div><p class="l">Suele tardar menos de un minuto. No cierres la página.</p>';
  if (!s) {
    if (!SB.que || (SB.que === 'videos' && !qv) || (SB.que === 'sonidos' && !qs)) SB.que = qv ? 'videos' : qs ? 'sonidos' : 'todo';
    return `${INFO.oye ? `<p class="l">Qué escucho</p><div class="op">${qv ? chip('subque', 'videos', 'Los videos', SB.que === 'videos') : ''}${qs ? chip('subque', 'sonidos', 'La voz o música que añadí', SB.que === 'sonidos') : ''}${qv && qs ? chip('subque', 'todo', 'Todo', SB.que === 'todo') : ''}${!qv && !qs ? '<p>Tu video no tiene sonido.</p>' : ''}</div><button class="btn" style="width:100%" data-a="subcrear" ${qv || qs ? '' : 'disabled'}>Crear subtítulos</button><p class="l">Termina antes de cortar y mover los clips: los subtítulos no se mueven con ellos. El sonido se envía a Fish Audio, el servicio de voces del bot, para escribirlo.</p>` : ''}<button class="btn b" style="width:100%;margin-top:6px" data-a="subnueva">Escribirlos yo</button>`;
  }
  const tabs = `<div class="op">${[['estilo', 'Estilo'], ['texto', 'Textos'], ['ajustes', 'Ajustes']].map(([v, n]) => chip('subver', v, n, SB.ver === v)).join('')}</div>`, e = Subs.aspecto(s);
  if (SB.ver === 'estilo') return `${tabs}<div class="ests">${Object.entries(Subs.ESTILOS).map(([k, x]) => `<button data-a="subest" data-v="${k}" class="${k === s.estilo ? 'on' : ''}"><canvas width="220" height="110" data-est="${k}"></canvas><span>${x.n}</span></button>`).join('')}</div>`;
  if (SB.ver === 'texto') return `${tabs}<p class="l">Corrige lo que haga falta. Toca el tiempo para verlo.</p>${s.frases.map((f, i) => `<div class="fr"><button data-a="subir" data-v="${i}" aria-label="Ver la frase">${reloj(f.t0)}</button><input class="t" data-fr="${i}" maxlength="300" value="${esc(Subs.texto(f))}" aria-label="Frase ${i + 1}"><button class="ib" data-a="subquita" data-v="${i}" aria-label="Quitar la frase">${ic('basura')}</button></div>`).join('')}<button class="btn b" style="width:100%;margin-top:10px" data-a="subnueva">Añadir una frase en ${reloj(t)}</button>`;
  return `${tabs}${des('Tamaño', '#subs.tam', 0.03, 0.2, 0.001, s.tam)}${des('Más arriba o más abajo', '#subs.y', -0.46, 0.46, 0.005, s.y, 'alto')}<p class="l">Palabras juntas</p>${ops('#subs.largo', Object.entries(Subs.LARGOS), s.largo)}<p class="l">Color de las letras</p>${col('#subs.color', e.c)}<p class="l">Color que resalta</p>${col('#subs.activo', e.a)}${s.color || s.activo ? '<button class="btn b" data-a="subcol">Volver a los colores del estilo</button>' : ''}${sw('Todo en mayúsculas', '#subs.mayus', s.mayus)}<p class="l">Letra</p><div class="op"><button data-op="#subs.fuente" data-v="" class="${s.fuente ? '' : 'on'}">La del estilo</button>${FUENTES.map(f => `<button data-op="#subs.fuente" data-v="${f}" class="${f === s.fuente ? 'on' : ''}" style="font-family:'${f}';font-weight:${PESO[f] || 400}">${f}</button>`).join('')}</div><div class="acts">${INFO.oye ? '<button class="btn b" data-a="subotra">Crearlos otra vez</button>' : ''}<button class="btn b" data-a="subfuera">Quitar los subtítulos</button></div>`;
}
// Los botones de estilo se mueven de verdad
function moverMuestras() {
  clearInterval(muestraT); const l = [...document.querySelectorAll('[data-est]')]; if (!l.length) return; for (const f of Subs.LETRAS) document.fonts.load(`${PESO[f] || 400} 30px "${f}"`, 'Así').catch(() => {});
  const fs = Object.fromEntries(l.map(c => [c.dataset.est, { ...Subs.nuevos([{ ...MUESTRA }]), estilo: c.dataset.est, tam: 0.15, y: 0 }]));
  muestraT = setInterval(() => { if (!l[0].isConnected) return clearInterval(muestraT); if (anda) return; const tt = performance.now() / 1000 % 2.7, v = $('hoja').getBoundingClientRect(); for (const c of l) { const r = c.getBoundingClientRect(); if (r.bottom < v.top || r.top > v.bottom) continue; const x = c.getContext('2d'); x.clearRect(0, 0, 220, 110); Subs.dibujar(x, fs[c.dataset.est], 220, 110, Math.min(tt, 2.1)); } }, 50);
}
async function crearSubs() {
  if (SB.va) return; SB.va = true; abrirHoja('subs'); const antes = P.subs;
  try {
    const { id } = await api('api/subs', { proyecto: P, que: SB.que }); let r; do { await dormir(1000); r = await api('api/subs-ver', { id }); } while (r.estado === 'haciendo' && vivo); if (r.estado !== 'listo') throw Error(r.error || 'No se pudieron crear los subtítulos.');
    const s = antes ? { ...antes } : Subs.nuevos(); s.frases = Subs.agrupar(r.palabras, s.largo); P.subs = s; SB.ver = 'estilo'; hecho(); irA(s.frases[0].t0 + 0.3); decir('Subtítulos listos. Elige un estilo y revisa los textos.');
  } catch (e) { falla(e); } SB.va = false; if (hojaActual === 'subs') abrirHoja('subs');
}
function frase(i) { SB.ver = 'texto'; elegir(null); irA(P.subs.frases[i].t0 + 0.05); abrirHoja('subs'); const e = document.querySelector(`[data-fr="${i}"]`); e?.scrollIntoView({ block: 'center' }); }
function nuevaFrase() {
  const s = P.subs ||= { ...Subs.nuevos(), largo: 5 }, l = s.frases; if (l.some(f => t >= f.t0 && t < f.t1)) { if (!l.length) P.subs = null; return decir('Ahí ya hay una frase. Mueve la aguja a un hueco.'); }
  const sig = l.find(f => f.t0 > t), t0 = Math.min(t, Math.max(0, Ti.total - 0.5)), t1 = Math.min(t0 + 2.5, sig?.t0 ?? Infinity, Math.max(Ti.total, t0 + 0.5)); if (t1 - t0 < 0.2) { if (!l.length) P.subs = null; return decir('Ahí no cabe otra frase.'); } const f = { t0, t1, p: Subs.repartir('Escribe aquí', t0, t1 - 0.2) }; l.push(f); l.sort((a, b) => a.t0 - b.t0); hecho(); frase(l.indexOf(f)); document.querySelector(`[data-fr="${l.indexOf(f)}"]`)?.select();
}
let largoParte = 0;
function abrirHoja(n) {
  const o = obj(), h = HOJAS[n]; if (['encima', 'stickers', 'leer', 'subs'].includes(n) && !P.clips.length) return decir('Primero añade un video o una foto de base.'); if (!h || (!o && !SIN_SEL.includes(n))) return cerrarHoja(); if (n !== 'musica') callar(); const misma = hojaActual === n, alto = misma ? $('hc').scrollTop : 0, iat = $('iat')?.value; hojaActual = n;
  $('hoja').hidden = false; $('hoja').innerHTML = `<div><h2>${h[0]}</h2><button class="ib" data-a="cerrarhoja" aria-label="Listo">${ic('ok')}</button></div><div id="hc">${h[1](o)}</div>`; $('hc').scrollTop = alto; if (n === 'musica') pintarOye(); if (n === 'subs') moverMuestras(); if (iat && $('iat')) $('iat').value = iat; if (n === 'filtro') minis(o); if (n === 'texto' && !misma) { const e = $('tx'); e.focus(); e.select(); }
}
function cerrarHoja() { callar(); hojaActual = null; if ($('hoja')) { $('hoja').hidden = true; $('hoja').innerHTML = ''; } }
function minis(o) { const src = fuente(`${sel.k === 'clip' ? 'c' : 'k'}${o.id}`, o); if (!src || !gl) return; const a = src.videoWidth || src.naturalWidth || src.width, b = src.videoHeight || src.naturalHeight || src.height, l = Math.min(a, b), q = hoja2d(84, 84); q.getContext('2d').drawImage(src, (a - l) / 2, (b - l) / 2, l, l, 0, 0, 84, 84); for (const c of document.querySelectorAll('[data-mini]')) c.getContext('2d').drawImage(gl(q, { filtro: c.dataset.mini, aj: {} }, 84, 84, 0), 0, 0); }

// Cambios que hacen las hojas. "#x" es del proyecto y "@x" es de lugar (respeta los puntos de animación).
function cambiar(r, v) {
  if (r === '#subs.largo') { P.subs.largo = +v; P.subs.frases = Subs.agrupar(P.subs.frases.flatMap(f => f.p), +v); return; }
  const o = obj(); if (r[0] === '#') return pon(P, r.slice(1), v); if (!o) return; if (r === '@parte' || r === '@largo') {
    const d = MED[o.m].dur; if (r === '@parte') { o.ini = Math.min(v, d - 0.3); o.fin = Math.min(d, o.ini + largoParte); } else { largoParte = v; o.fin = Math.min(d, o.ini + v); if (o.fin - o.ini < v - 0.05) o.ini = Math.max(0, o.fin - v); }
    const otro = document.querySelector(r === '@parte' ? '[data-p="@largo"]' : '[data-p="@parte"]'), n = r === '@parte' ? o.fin - o.ini : o.ini; if (otro) { otro.value = n; otro.previousElementSibling.textContent = FMT.min(n); }
    if (sel.k === 'capa') o.t1 = o.t0 + (o.fin - o.ini) / o.vel; return;
  } if (r[0] === '@') return ponerLugar(o, { [r.slice(1)]: v });
  if (r === 'son') o.mudo = !v; else if (r === 'croma') o.croma = v ? { c: '#00ff00', s: 0.25, b: 0.08 } : null; else if (r === 'tr.t') o.tr = v ? { t: v, d: o.tr?.d || 0.5 } : null;
  else if (r === 'vel') { const antes = o.vel; o.vel = +v; if (sel.k === 'capa') o.t1 = o.t0 + (o.fin - o.ini) / o.vel; for (const k of o.kf || []) k.t *= antes / o.vel; } else pon(o, r, v);
  if (r === 'tr.t' && v) { recalcular(); const f = Ti.filas[iClip(o.id)]; verTr(f); }
  if ((r === 'ent' || r === 'sal') && v) { const [a, b] = tramoDe('capa', o); verTramo(r === 'ent' ? a : Math.max(a, b - 0.8), r === 'ent' ? Math.min(b, a + 1) : b - 0.02); }
}
let hastaT = null; const verTr = f => verTramo(Math.max(0, f.t0 - 0.4), Math.min(Ti.total, f.t0 + f.td + 0.4));
function verTramo(a, b) { pausar(); setTimeout(() => { irA(a); clearInterval(hastaT); andar(); hastaT = setInterval(() => { if (!anda) return clearInterval(hastaT); if (t >= b) { clearInterval(hastaT); pausar(); } }, 30); }, 60); }

function partir(k, o, x) { // divide un elemento en el momento x de la línea de tiempo; devuelve la segunda parte
  const [a, b] = tramoDe(k, o), u = x - a; if (u < 0.08 || b - x < 0.08) return null; const n = copia(o); n.id = nid(); const sigue = o.kf?.length ? (() => { const e = M.estado({ ...o, mov: '', ent: '', sal: '', bucle: '' }, 1e6); return { t: 0, x: e.x.v(u), y: e.y.v(u), z: e.z.v(u), ang: e.ang.v(u) * 180 / Math.PI }; })() : null;
  if (o.kf?.length) { n.kf = [sigue, ...o.kf.filter(q => q.t > u).map(q => ({ ...q, t: q.t - u }))]; o.kf = [...o.kf.filter(q => q.t < u), { ...sigue, t: u }]; }
  if ('ini' in o && !(MED[o.m]?.tipo === 'imagen')) { const c = o.ini + u * o.vel; o.fin = c; n.ini = c; } else if (k === 'clip') { n.fin = o.fin - u; o.fin = u; }
  if (k !== 'clip') n.t0 = x; if (k === 'capa') { o.t1 = x; n.ent = ''; o.sal = ''; } if ('fs' in o) { o.fs = 0; n.fe = 0; } if (k === 'clip') n.tr = null; const l = P[LISTA[k]]; l.splice(l.indexOf(o) + 1, 0, n); if (k === 'clip') recalcular(); return n;
}
const partirClips = x => { const i = clipEn(x); return i >= 0 ? partir('clip', P.clips[i], x) : null; };
function quitarTramo(a, b) { partirClips(a); partirClips(b); const v = P.clips.filter((c, i) => { const m = (Ti.filas[i].t0 + Ti.filas[i].t1) / 2; return !(m > a && m < b); }); P.clips = v; recalcular(); const d = b - a, mueve = x => (x <= a ? x : x < b ? a : x - d); P.capas = P.capas.filter(c => !(c.t0 >= a && c.t1 <= b)); for (const c of P.capas) { c.t0 = mueve(c.t0); c.t1 = Math.max(c.t0 + 0.1, mueve(c.t1)); } for (const x of P.audios) x.t0 = mueve(x.t0); }
function borrarSel() { const o = obj(); if (!o) return; P[LISTA[sel.k]] = P[LISTA[sel.k]].filter(x => x !== o); if (sel.k === 'clip' && P.clips[0]) P.clips[0].tr = null; sel = null; cerrarHoja(); hecho(); }
async function derivar(que) { const o = obj(), id = o.id; decir(que === 'invertir' ? 'Dándole la vuelta… puedes seguir editando' : 'Estabilizando… puedes seguir editando'); const r = await api('api/derivar', { id: o.m, que, ini: o.ini, fin: o.fin }); const m = await listo(r.id), c = P.clips.find(x => x.id === id); if (!c) return; c.m = r.id; c.ini = 0; c.fin = m.dur; hecho(); decir('Listo'); }

const A = {
  video: () => pedirArchivos('clip', 'video/*,image/*'), audio: () => pedirArchivos('audio', 'audio/*,video/*'), encima: () => (P.clips.length ? pedirArchivos('capa', 'video/*,image/*') : decir('Primero añade un video o una foto de base.')), subirarch: () => pedirArchivos('archivo', 'video/*,image/*,audio/*'), cambiar: () => pedirArchivos({ cambia: { ...sel } }, sel.k === 'audio' ? 'audio/*,video/*' : 'video/*,image/*', false),
  recortar: () => empezarRecorte(), recok: () => ponerRecorte(), recno: () => finRecorte(), rectodo: () => { rc.r = { x: 0, y: 0, w: 1, h: 1 }; rc.prop = 'libre'; firmaBarra = ''; barra(); marcoR(); }, recprop: d => { rc.prop = d.v; const p = propR(); if (p) { const { x, y, w, h } = rc.r, a = Math.min(1, p), b = a / p; rc.r = { x: lim(x + w / 2 - a / 2, 0, 1 - a), y: lim(y + h / 2 - b / 2, 0, 1 - b), w: a, h: b }; } const s = $('barra').scrollLeft; firmaBarra = ''; barra(); $('barra').scrollLeft = s; marcoR(); },
  voz1: d => { VO.txt = $('vtx').value; VO[d.k] = d.v; abrirHoja('leer'); }, frase: d => { pausar(); frase(+d.i); }, subque: d => { SB.que = d.v; abrirHoja('subs'); }, subcrear: () => crearSubs(), subnueva: () => nuevaFrase(), subver: d => { SB.ver = d.v; abrirHoja('subs'); $('hc').scrollTop = 0; }, subest: d => { P.subs.estilo = d.v; hecho(); abrirHoja('subs'); if (!anda) { const f = P.subs.frases[Math.max(0, Subs.cual(P.subs, t))]; verTramo(f.t0, Math.min(Ti.total, f.t1 + 1)); } }, subir: d => { const f = P.subs.frases[+d.v]; verTramo(f.t0, f.t1); }, subquita: d => { P.subs.frases.splice(+d.v, 1); if (!P.subs.frases.length) P.subs = null; hecho(); abrirHoja('subs'); }, subcol: () => { P.subs.color = P.subs.activo = ''; hecho(); abrirHoja('subs'); }, subotra: () => modal('<h2>¿Crear los subtítulos otra vez?</h2><p>Se pierden las correcciones que hiciste en los textos. El estilo se queda.</p><div class="acts"><button class="btn" data-m="si">Crearlos otra vez</button></div>', v => { if (v === 'si') crearSubs(); }), subfuera: () => { P.subs = null; hecho(); abrirHoja('subs'); decir('Subtítulos quitados. Puedes deshacer.'); },
  stdonde: d => { ST.donde = d.v; verStickers(true); }, stpack: d => abrirPack(+d.v), stponer: d => ponerSticker(+d.v), stvolver: () => { const s = ST[ST.donde]; s.pack = null; verStickers(); $('hc').scrollTop = s.alto || 0; },
  oye: d => escuchar(YT.musica.l[+d.v].id),
  yt: async d => {
    const k = hojaActual, c = YT[k].l[+d.v], x0 = t, que = { musica: 'audio', video: 'clip', encima: 'capa' }[k]; cerrarHoja(); decir(`Bajando «${c.titulo}»… puedes seguir editando`);
    try { const { id } = await api('api/bajar', { id: c.id, nombre: c.titulo, tipo: k === 'musica' ? 'audio' : 'video' }); MED[id] = { id, nombre: c.titulo, estado: 'preparando' }; carga(); await listo(id); meter(id, que, null, x0); decir(`${k === 'musica' ? 'Canción puesta' : 'Video puesto'}. En «Parte» eliges qué trozo se usa.`); } catch (e) { falla(e); }
  },
  oir: () => { const [a, b] = tramoDe(sel.k, obj()); verTramo(a, Math.min(b, Ti.total, a + 12)); }, soltar: () => elegir(null), cerrarhoja: () => cerrarHoja(), des: () => ir(hp - 1), re: () => ir(hp + 1), ver: () => (anda ? pausar() : andar()), mas: () => zoomLinea(pps * 1.5), menos: () => zoomLinea(pps / 1.5),
  llena: () => { const s = document.body.classList.toggle('llena'); (s ? document.documentElement.requestFullscreen?.() : document.fullscreenElement && document.exitFullscreen())?.catch?.(() => {}); setTimeout(medirVisor, 60); },
  kf: () => { const o = obj(); if (!o) return; const k = puntoEn(o); if (k) { o.kf.splice(o.kf.indexOf(k), 1); if (!o.kf.length) Object.assign(o, { x: k.x, y: k.y, z: k.z, ang: k.ang }); } else { (o.kf ||= []).push({ t: local(o), ...lugarDe(o) }); o.kf.sort((a, b) => a.t - b.t); if (o.kf.length === 1) decir('Punto puesto. Avanza y mueve el elemento: el movimiento se crea solo.'); } hecho(); },
  dividir: () => { const o = obj(), n = partir(sel.k, o, t); if (!n) return decir('Pon la aguja en medio del elemento para dividirlo.'); hecho(); elegir(sel.k, n.id); }, borrar: borrarSel,
  duplicar: () => { const o = obj(), n = copia(o), l = P[LISTA[sel.k]]; n.id = nid(); if (sel.k === 'clip') l.splice(l.indexOf(o) + 1, 0, n); else { const [a, b] = tramoDe(sel.k, o); if (sel.k === 'capa') { n.x += 0.04; n.y += 0.04; for (const k of n.kf) { k.x += 0.04; k.y += 0.04; } } else n.t0 = b; if (sel.k === 'audio' && a === b) return; l.push(n); } hecho(); elegir(sel.k, n.id); },
  girar: () => { const o = obj(); ponerLugar(o, { ang: (Math.round(lugarDe(o).ang / 90) + 1) * 90 }); if (sel.k === 'clip' && !o.kf.length) o.ang = o.ang > 180 ? o.ang - 360 : o.ang; hecho(); }, eh: () => { const o = obj(); o.eh = !o.eh; hecho(); }, ev: () => { const o = obj(); o.ev = !o.ev; hecho(); }, encajar: () => { const o = obj(); o.enc = o.enc === 'llenar' ? 'caber' : 'llenar'; hecho(); }, centrar: () => { Object.assign(obj(), copia(BASE), { mov: '', rec: null }); hecho(); decir('Tamaño, recorte, giro y posición como al principio'); },
  izq: () => correr(-1), der: () => correr(1), frente: () => apilar(1), detras: () => apilar(-1), invertir: () => derivar('invertir').catch(falla), estabilizar: () => derivar('estabilizar').catch(falla),
  congelar: async () => { const o = obj(), f = Ti.filas[iClip(o.id)], x = t, u = o.ini + lim(x - f.t0, 0, f.dur) * o.vel; try { decir('Congelando…'); const r = await api('api/congelar', { id: o.m, t: u }); await listo(r.id); const c = P.clips.find(q => q.id === o.id); if (!c) return; const g = Ti.filas[iClip(c.id)], n = partir('clip', c, x), i = iClip(c.id) + (n || x - g.t0 > g.dur / 2 ? 1 : 0), z = hacerClip(r.id, { fin: 2, ...copia({ enc: c.enc, x: c.x, y: c.y, z: c.z, ang: c.ang, aj: c.aj, fx: c.fx, filtro: c.filtro, eh: c.eh, ev: c.ev, rec: c.rec }) }); P.clips.splice(i, 0, z); hecho(); elegir('clip', z.id); } catch (e) { falla(e); } },
  separar: () => { const o = obj(), [a] = tramoDe('clip', o), n = { id: nid(), m: o.m, ini: o.ini, fin: o.fin, t0: a, vel: lim(o.vel, 0.5, 2), ...SON, vol: o.vol, voz: o.voz, bajar: false }; if (o.vel < 0.5 || o.vel > 2) return decir('Con esa velocidad no se puede separar el audio (de 0,5× a 2×).'); o.mudo = true; P.audios.push(n); hecho(); elegir('audio', n.id); decir('El audio ya está aparte'); },
  acapa: () => { const o = obj(), [a, b] = tramoDe('clip', o), m = MED[o.m], n = hacerCapa('medio', { ...copia(o), id: nid(), tipo: 'medio', t0: a, t1: b, kf: [], x: 0, y: 0, z: 0.5, ang: 0, forma: '', croma: null }); delete n.tr; delete n.mov; delete n.enc; P.clips = P.clips.filter(c => c !== o); if (P.clips[0]) P.clips[0].tr = null; recalcular(); const l = n.t1 - n.t0; n.t0 = Math.min(n.t0, Math.max(0, Ti.total - 0.5)); n.t1 = n.t0 + l; if (m.tipo === 'imagen') n.fin = l; P.capas.push(n); hecho(); irA(n.t0 + 0.02); elegir('capa', n.id); },
  aclip: () => { const o = obj(), n = hacerClip(o.m, { ini: o.ini, fin: MED[o.m].tipo === 'imagen' ? o.t1 - o.t0 : o.fin, vel: o.vel, aj: copia(o.aj), fx: copia(o.fx), filtro: o.filtro, eh: o.eh, ev: o.ev, rec: copia(o.rec || null), vol: o.vol, mudo: o.mudo, voz: o.voz }); P.capas = P.capas.filter(c => c !== o); P.clips.push(n); hecho(); irA(Ti.filas.at(-1).t0 + 0.02); elegir('clip', n.id); },
  texto: () => { if (!P.clips.length) return decir('Primero añade un video o una foto.'); const c = hacerCapa('texto', { txt: '', tam: 0.1, color: '#ffffff', fuente: 'Nunito', borde: 0.35, colorB: '#000000', fondo: 0, colorF: '#000000', sombra: 0, alin: 'centro' }); if (c.t0 > Ti.total - 0.5) { c.t0 = Math.max(0, Ti.total - 3); c.t1 = c.t0 + 3; t = c.t0; } P.capas.push(c); hecho(); elegir('capa', c.id); abrirHoja('texto'); },
  censura: () => { if (!P.clips.length) return decir('Primero añade un video o una foto.'); const c = hacerCapa('censura', { w: 0.35, h: 0.18, modo: 'pixel', color: '#000000' }); if (c.t0 > Ti.total - 0.5) { c.t0 = Math.max(0, Ti.total - 3); c.t1 = c.t0 + 3; t = c.t0; } P.capas.push(c); hecho(); elegir('capa', c.id); },
  todos: d => { const o = obj(); for (const c of P.clips) if (c !== o) for (const k of d.v.split(',')) { if (k === 'tr' && c === P.clips[0]) continue; c[k] = copia(o[k] ?? null); } hecho(); decir('Aplicado a todos los clips'); }, limpiar: d => { obj()[d.v] = {}; hecho(); abrirHoja(hojaActual); },
  usar: d => { const m = MED[d.v]; cerrarHoja(); if (m.tipo === 'audio' || !P.clips.length) return meter(m.id, m.tipo === 'audio' ? 'audio' : 'clip'); modal(`<h2>¿Dónde lo pongo?</h2><div class="acts"><button class="btn" data-m="clip">En la pista principal</button><button class="btn b" data-m="capa">Encima del video</button>${m.audio ? '<button class="btn b" data-m="audio">Solo su sonido</button>' : ''}</div>`, v => { if (v) meter(m.id, v); }); },
  quitararch: async d => { if ([...P.clips, ...P.capas, ...P.audios].some(x => x.m === d.v)) return decir('Lo estás usando en el video. Bórralo primero de la línea de tiempo.'); try { await api('api/quitar', { id: d.v }); recibir(await api('api/estado')); hist = [JSON.stringify(P)]; hp = 0; pintarTodo(); } catch (e) { falla(e); } },
  gotero: () => { cerrarHoja(); const o = obj(), f = fuente(`k${o.id}`, o); if (!f) return; decir('Toca en el video el color que quieres quitar'); const v = $('visor'), alTocar = e => { e.stopPropagation(); e.preventDefault(); v.removeEventListener('pointerdown', alTocar, true); const [x, y] = enCuadro(e), d = medidaCapa(o, t), dx = x - d.x, dy = y - d.y, u = lim((dx * Math.cos(-d.ang) - dy * Math.sin(-d.ang)) / d.w * (o.eh ? -1 : 1) + 0.5, 0, 0.999), w = lim((dx * Math.sin(-d.ang) + dy * Math.cos(-d.ang)) / d.h * (o.ev ? -1 : 1) + 0.5, 0, 0.999), k = hoja2d(1, 1).getContext('2d'), an = f.videoWidth || f.naturalWidth, al = f.videoHeight || f.naturalHeight; k.drawImage(f, u * an - 2, w * al - 2, 5, 5, 0, 0, 1, 1); o.croma.c = `#${[...k.getImageData(0, 0, 1, 1).data].slice(0, 3).map(q => q.toString(16).padStart(2, '0')).join('')}`; hecho(); abrirHoja('croma'); }; v.addEventListener('pointerdown', alTocar, true); },
  ia: async (d, b) => { const x = $('iat').value.trim(); if (!x) return decir('Escribe qué quieres hacer.'); b.disabled = true; b.textContent = 'Pensando…'; try { const r = await api('api/ia', { texto: x, resumen: resumen() }); const n = r.ordenes.filter(o => { try { return ordenIA(o); } catch { return false; } }).length; if (n) { $('iat').value = ''; sel = null; cerrarHoja(); hecho(); decir(`${n === 1 ? 'Hice 1 cambio' : `Hice ${n} cambios`}. Si no te gusta, pulsa deshacer.`); } else decir('La IA no encontró cómo hacer eso. Dilo de otra forma.'); } catch (e) { falla(e); } b.disabled = false; b.textContent = 'Hacer los cambios'; },
  grabar: () => (grabando ? pararGrabar() : empezarGrabar()), dibujar: () => empezarDibujo(), exp: () => exportar(), salir: () => modal('<h2>¿Salir del editor?</h2><p>Puedes cerrar la página sin más: tu proyecto se guarda 2 horas. O borrarlo todo ahora mismo.</p><div class="acts"><button class="btn b" data-m="">Seguir editando</button><button class="btn" data-m="s">Borrar todo y salir</button></div>', async v => { if (!v) return; try { clearTimeout(tg); await api('api/salir', {}); fin('Listo', `Se borraron tus archivos del servidor. ${OTRO}`); } catch (e) { falla(e); } }), cerrardlg: () => $('dlg').close(),
};
function correr(d) { const o = obj(), i = iClip(o.id), l = P.clips; if (!l[i + d]) return; [l[i], l[i + d]] = [l[i + d], l[i]]; l[0].tr = null; recalcular(); t = Ti.filas[i + d].t0 + Ti.filas[i + d].td + 0.02; hecho(); }
function apilar(d) { const o = obj(), i = P.capas.indexOf(o), toca = c => c !== o && c.t0 < o.t1 && c.t1 > o.t0, l = P.capas; let j = i + d; while (l[j] && !toca(l[j])) j += d; if (!l[j]) return decir(d > 0 ? 'Ya está al frente' : 'Ya está atrás del todo'); l.splice(i, 1); l.splice(j, 0, o); hecho(); }

/* ---------- IA ---------- */
const resumen = () => JSON.stringify({ dura: +Ti.total.toFixed(2), formato: P.formato, aguja: +t.toFixed(2), clips: P.clips.map((c, i) => ({ n: i + 1, desde: +Ti.filas[i].t0.toFixed(2), hasta: +Ti.filas[i].t1.toFixed(2), tipo: MED[c.m]?.tipo, vel: c.vel, vol: c.vol, filtro: c.filtro, transicion: c.tr?.t })), textos: P.capas.filter(c => c.tipo === 'texto').map(c => ({ txt: c.txt.slice(0, 40), desde: +c.t0.toFixed(2), hasta: +c.t1.toFixed(2) })) });
function ponerIA(c, v) {
  const num = (k, a, b) => { if (Number.isFinite(v[k])) return lim(v[k], a, b); }; for (const [k, a, b] of [['vel', 0.1, 10], ['vol', 0, 3], ['z', 0.05, 5], ['ang', -360, 360]]) { const n = num(k, a, b); if (n !== undefined) c[k] = n; }
  for (const k of ['brillo', 'contraste', 'sat', 'temp']) { const n = num(k, -1, 1); if (n !== undefined) c.aj[k] = n; } for (const k of Object.keys(M.EFECTOS)) { const n = num(k, 0, 1); if (n !== undefined) c.fx[k] = n; }
  for (const [k, l] of [['filtro', M.FILTROS], ['voz', M.VOCES], ['mov', M.MOVIMIENTOS]]) if (v[k] === '' || Object.hasOwn(l, v[k] ?? '-')) c[k] = v[k]; for (const k of ['mudo', 'eh']) if (typeof v[k] === 'boolean') c[k] = v[k]; if (['llenar', 'caber'].includes(v.enc)) c.enc = v.enc;
}
function ordenIA(o) {
  recalcular(); const T = Ti.total, a = lim(+o.desde || 0, 0, T), b = lim(Number.isFinite(+o.hasta) && o.hasta != null ? +o.hasta : T, 0, T), cual = o.n === 'todos' ? P.clips : [P.clips[o.n - 1]].filter(Boolean);
  switch (o.o) {
    case 'clip': cual.forEach(c => ponerIA(c, o.poner || {})); recalcular(); if (o.n === 'todos' && T && Math.abs(Ti.total - T) > 0.05) { const k = Ti.total / T; for (const c of P.capas) { c.t0 *= k; c.t1 *= k; for (const q of c.kf || []) q.t *= k; } } return cual.length > 0; case 'tramo': { if (b - a < 0.1) return false; partirClips(a); partirClips(b); const l = P.clips.filter((c, i) => { const m = (Ti.filas[i].t0 + Ti.filas[i].t1) / 2; return m > a && m < b; }); l.forEach(c => ponerIA(c, o.poner || {})); return l.length > 0; }
    case 'cortar': if (b - a < 0.05 || b - a >= T - 0.05) return false; quitarTramo(a, b); return true; case 'dejar': if (b - a < 0.1) return false; if (b < T - 0.05) quitarTramo(b, T); if (a > 0.05) quitarTramo(0, a); return true; case 'dividir': return !!partirClips(+o.t);
    case 'borrar': if (!P.clips[o.n - 1] || P.clips.length < 2) return false; P.clips.splice(o.n - 1, 1); P.clips[0].tr = null; return true; case 'mover': { const [c] = P.clips.splice(o.n - 1, 1); if (!c) return false; P.clips.splice(o.a - 1, 0, c); P.clips[0].tr = null; return true; }
    case 'transicion': { const l = cual.filter(c => c !== P.clips[0]); if (o.t && !Object.hasOwn(M.TRANSICIONES, o.t)) return false; l.forEach(c => { c.tr = o.t ? { t: o.t, d: lim(+o.d || 0.5, 0.1, 3) } : null; }); return l.length > 0; }
    case 'texto': if (!o.txt) return false; P.capas.push(hacerCapa('texto', { txt: String(o.txt).slice(0, 500), t0: Math.min(a, T - 0.2), t1: Math.max(b, a + 0.2), y: lim(+o.y || 0, -0.45, 0.45), tam: lim(+o.tam || 0.1, 0.03, 0.4), color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#ffffff', fuente: 'Nunito', borde: 0.35, colorB: '#000000', fondo: 0, colorF: '#000000', sombra: 0, alin: 'centro', ent: Object.hasOwn(M.ENTRADAS, o.ent ?? '-') ? o.ent : '' })); return true;
    case 'formato': if (!Object.hasOwn(M.FORMATOS, o.v)) return false; P.formato = o.v; return true; case 'fondo': P.fondo = /^#[0-9a-f]{6}$/i.test(o.v) ? { tipo: 'color', color: o.v } : { ...P.fondo, tipo: 'borroso' }; return true;
  } return false;
}

/* ---------- Grabar la voz ---------- */
let grabando = null;
async function empezarGrabar() {
  if (!P.clips.length) return decir('Primero añade un video o una foto.'); let flujo; try { flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { return decir('El navegador no me dejó usar el micrófono. Dale permiso en el candado de la dirección.'); }
  if (t >= Ti.total - 0.2) t = 0; const r = new MediaRecorder(flujo), partes = [], desde = t; r.ondataavailable = e => partes.push(e.data);
  r.onstop = async () => { flujo.getTracks().forEach(q => q.stop()); const b = new Blob(partes, { type: r.mimeType }); if (b.size < 800) return decir('La grabación quedó vacía.'); try { const id = await subir(new File([b], 'Mi voz')), m = await listo(id), a = { id: nid(), m: id, ini: 0, fin: m.dur, t0: desde, vel: 1, ...SON, bajar: false }; P.audios.push(a); hecho(); elegir('audio', a.id); } catch (e) { falla(e); } };
  r.start(1000); grabando = r; elegir(null); firmaBarra = ''; $('barra').innerHTML = '<button class="btn" style="flex:1;margin:6px" data-a="grabar">● Grabando. Toca para terminar</button>'; andar(); for (const q of reps.values()) q.e.muted = true;
}
function pararGrabar() { const r = grabando; grabando = null; for (const q of reps.values()) q.e.muted = false; if (r?.state !== 'inactive') r?.stop(); pausar(); firmaBarra = ''; barra(); }

/* ---------- Recortar la imagen ---------- */
const PROPS = { libre: 'Libre', original: 'Original', '9:16': '9:16', '4:5': '4:5', '3:4': '3:4', '1:1': '1:1', '4:3': '4:3', '16:9': '16:9' };
// El marco se mueve sobre la imagen tal como se ve (girada o en espejo); esto pasa de una a otra
const giraR = (r, n) => { for (let i = 0; i < n % 4; i++) r = { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w }; return r; }, espejoR = (r, o) => ({ ...r, x: o.eh ? 1 - r.x - r.w : r.x, y: o.ev ? 1 - r.y - r.h : r.y });
function empezarRecorte() {
  const o = obj(), m = MED[o?.m]; if (m?.estado !== 'listo') return decir('Espera a que el archivo esté listo.'); cerrarHoja(); pausar();
  const [a, b] = sel.k === 'clip' ? [Ti.filas[iClip(o.id)].t0, Ti.filas[iClip(o.id)].t1] : [o.t0, o.t1]; if (t < a || t >= b) irA(Math.min(a + 0.02, Ti.total)); cuadro();
  const q = ((Math.round(lugarDe(o).ang / 90) % 4) + 4) % 4; rc = { o, k: sel.k, q, prop: 'libre', r: giraR(espejoR(o.rec || { x: 0, y: 0, w: 1, h: 1 }, o), q), de: q % 2 ? m.alto / m.ancho : m.ancho / m.alto };
  const d = document.createElement('div'); d.id = 'rec'; d.innerHTML = `<div id="recv"><canvas></canvas><div id="recm"><i></i><i></i>${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(l => `<b data-l="${l}"></b>`).join('')}</div></div>`; $('visor').append(d);
  for (const [n, f] of [['pointerdown', tomarR], ['pointermove', moverR], ['pointerup', soltarR], ['pointercancel', soltarR]]) d.addEventListener(n, f);
  for (const e of [document.querySelector('header'), $('mandos'), $('marco')]) e.inert = true; rc.mira = new ResizeObserver(pintarR); rc.mira.observe(d); rc.reloj = setInterval(pintarR, 200); firmaBarra = ''; barra(); pintarR();
}
function pintarR() {
  const d = $('rec'); if (!rc || !d) return; const an = d.clientWidth - 32, al = d.clientHeight - 32, w = Math.max(40, Math.min(an, al * rc.de)), h = w / rc.de, v = $('recv'), cv = v.firstChild, { o, q } = rc; v.style.width = `${w}px`; v.style.height = `${h}px`; marcoR();
  const f = fuenteEntera(`${rc.k === 'clip' ? 'c' : 'k'}${o.id}`, o); if (!f) return pedir(); const e = Math.min(2, devicePixelRatio || 1), x = talla(cv, Math.round(w * e), Math.round(h * e)), [a, b] = q % 2 ? [cv.height, cv.width] : [cv.width, cv.height];
  x.save(); x.clearRect(0, 0, cv.width, cv.height); x.translate(cv.width / 2, cv.height / 2); x.rotate(q * Math.PI / 2); x.scale(o.eh ? -1 : 1, o.ev ? -1 : 1); x.drawImage(f, -a / 2, -b / 2, a, b); x.restore();
}
function marcoR() { const e = $('recm').style, r = rc.r; e.left = `${r.x * 100}%`; e.top = `${r.y * 100}%`; e.width = `${r.w * 100}%`; e.height = `${r.h * 100}%`; $('recm').className = rc.prop === 'libre' ? '' : 'fijo'; }
const propR = () => (rc.prop === 'libre' ? 0 : (rc.prop === 'original' ? rc.de : M.FORMATOS[rc.prop]) / rc.de); // ancho entre alto, en fracciones
function tomarR(e) { e.stopPropagation(); if (rc.g) return; $('rec').setPointerCapture(e.pointerId); const l = e.target.dataset?.l; if (!l && !e.target.closest('#recm')) return; rc.g = { id: e.pointerId, l: l || '', x: e.clientX, y: e.clientY, r: { ...rc.r } }; }
function moverR(e) {
  e.stopPropagation(); const g = rc?.g; if (g?.id !== e.pointerId) return; const v = $('recv'), dx = (e.clientX - g.x) / v.clientWidth, dy = (e.clientY - g.y) / v.clientHeight, min = 0.08, p = propR(), r = { ...g.r }, x1 = r.x + r.w, y1 = r.y + r.h;
  if (!g.l) { r.x = lim(r.x + dx, 0, 1 - r.w); r.y = lim(r.y + dy, 0, 1 - r.h); }
  else if (p) { // proporción fija: solo hay esquinas, y la contraria no se mueve
    const izq = g.l.includes('w'), arr = g.l.includes('n'), w = lim(Math.max(r.w + (izq ? -dx : dx), (r.h + (arr ? -dy : dy)) * p), Math.min(1, Math.max(min, min * p)), Math.min(izq ? x1 : 1 - r.x, (arr ? y1 : 1 - r.y) * p)); r.w = w; r.h = w / p; if (izq) r.x = x1 - r.w; if (arr) r.y = y1 - r.h;
  } else {
    if (g.l.includes('w')) { r.x = lim(r.x + dx, 0, x1 - min); r.w = x1 - r.x; } if (g.l.includes('e')) r.w = lim(r.w + dx, min, 1 - r.x);
    if (g.l.includes('n')) { r.y = lim(r.y + dy, 0, y1 - min); r.h = y1 - r.y; } if (g.l.includes('s')) r.h = lim(r.h + dy, min, 1 - r.y);
  }
  rc.r = r; marcoR();
}
function soltarR(e) { e.stopPropagation(); if (rc?.g?.id === e.pointerId) rc.g = null; }
function barraRecorte() { if (firmaBarra === 'rec') return; firmaBarra = 'rec'; $('barra').innerHTML = `<button class="h atras" data-a="recok" aria-label="Aplicar el recorte">${ic('ok')}</button><button class="h r" data-a="recno">${ic('x')}<span>Cancelar</span></button><button class="h" data-a="rectodo">${ic('des')}<span>Entero</span></button><div class="op" id="recp">${Object.entries(PROPS).map(([k, n]) => `<button data-a="recprop" data-v="${k}" class="${k === rc.prop ? 'on' : ''}">${n}</button>`).join('')}</div>`; $('barra').scrollLeft = 0; }
function finRecorte() { clearInterval(rc.reloj); rc.mira.disconnect(); $('rec').remove(); for (const e of [document.querySelector('header'), $('mandos'), $('marco')]) e.inert = false; rc = null; firmaBarra = ''; barra(); pedir(); }
function ponerRecorte() {
  const { o, k, q } = rc, r = espejoR(giraR(rc.r, 4 - q), o), antes = o.rec?.w || 1, entero = r.w > 0.995 && r.h > 0.995; o.rec = entero ? null : Object.fromEntries(Object.entries(r).map(([c, v]) => [c, lim(+v.toFixed(4), 0, 1)]));
  if (k === 'capa') { const f = (o.rec?.w || 1) / antes; for (const c of [o, ...(o.kf || [])]) c.z = lim(c.z * f, 0.02, 5); } // lo que queda no cambia de tamaño
  finRecorte(); hecho(); if (!entero) decir(k === 'capa' ? 'Recortado' : iClip(o.id) || P.formato !== 'original' ? 'Recortado. Con «Llenar» ocupa todo el cuadro.' : 'Recortado. El video tomó esa forma.');
}

/* ---------- Dibujar encima ---------- */
function empezarDibujo() {
  if (!P.clips.length) return decir('Primero añade un video o una foto.'); pausar(); elegir(null); dibujo = { l: [], c: '#ff4d6d', g: 0.015 }; const cv = hoja2d(W, H); cv.id = 'pinta'; cv.style.cssText = `position:absolute;width:${$('lienzo').style.width};height:${$('lienzo').style.height}`; $('visor').append(cv); firmaBarra = ''; barraDibujo();
}
function barraDibujo() { $('barra').innerHTML = `<button class="h atras" data-d="fin" aria-label="Poner el dibujo">${ic('ok')}</button><button class="h" data-d="des">${ic('des')}<span>Deshacer</span></button><button class="h r" data-d="no">${ic('x')}<span>Cancelar</span></button><div class="op" style="flex-wrap:nowrap;align-items:center">${COLORES.map(c => `<button class="c ${dibujo.c === c ? 'on' : ''}" data-d="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}${[[0.007, 'Fino'], [0.015, 'Medio'], [0.035, 'Grueso']].map(([g, n]) => `<button data-d="g${g}" class="${dibujo.g === g ? 'on' : ''}">${n}</button>`).join('')}</div>`; }
function pintaTrazos(x, k) { x.clearRect(0, 0, W * k, H * k); x.lineCap = x.lineJoin = 'round'; for (const l of dibujo.l) { x.strokeStyle = l.c; x.lineWidth = l.g * W * k; x.beginPath(); l.p.forEach(([a, b], i) => (i ? x.lineTo(a * k, b * k) : x.moveTo(a * k, b * k))); if (l.p.length === 1) x.lineTo(l.p[0][0] * k + 0.1, l.p[0][1] * k); x.stroke(); } }
function trazo(e, que) { if (que === 'baja') { $('visor').setPointerCapture(e.pointerId); dibujo.l.push({ c: dibujo.c, g: dibujo.g, p: [enCuadro(e)], id: e.pointerId }); } else { const l = dibujo.l.findLast(q => q.id === e.pointerId); if (!l) return; if (que === 'sube') { l.id = null; return; } for (const q of e.getCoalescedEvents?.() || [e]) l.p.push(enCuadro(q)); } pintaTrazos($('pinta').getContext('2d'), 1); }
async function alDibujo(d) {
  if (d === 'des') { dibujo.l.pop(); pintaTrazos($('pinta').getContext('2d'), 1); } else if (d === 'no' || (d === 'fin' && !dibujo.l.length)) { dibujo = null; $('pinta').remove(); firmaBarra = ''; barra(); }
  else if (d === 'fin') { const k = 1080 / Math.min(W, H), cv = hoja2d(Math.round(W * k), Math.round(H * k)); pintaTrazos(cv.getContext('2d'), k); dibujo = null; $('pinta').remove(); firmaBarra = ''; barra(); try { decir('Poniendo el dibujo…'); const id = await mandarDibujo(cv, 'Dibujo'); recibir(await api('api/estado')); const c = hacerCapa('medio', { m: id, ...IMG(), ...SON, ini: 0, fin: 3, vel: 1, z: 1, forma: '', croma: null }); if (c.t0 > Ti.total - 0.5) { c.t0 = Math.max(0, Ti.total - 3); c.t1 = c.t0 + 3; } P.capas.push(c); hecho(); elegir('capa', c.id); decir('Dibujo puesto'); } catch (e) { falla(e); } }
  else { if (d[0] === 'g') dibujo.g = +d.slice(1); else dibujo.c = d; barraDibujo(); }
}
const mandarDibujo = async (cv, n = 'Texto') => (await api(`api/dibujo?n=${n}`, await new Promise(ok => cv.toBlob(ok, 'image/png')))).id;

/* ---------- Exportar ---------- */
let alCerrarDlg = null; function modal(html, alElegirM) { const d = $('dlg'); d.innerHTML = `<button class="ib" data-a="cerrardlg" aria-label="Cerrar">${ic('x')}</button>${html}`; alCerrarDlg = alElegirM || null; if (!d.open) d.showModal(); d.scrollTop = 0; }
let E = { corto: 720, tipo: 'video', pie: '', como: 'video' }, viendo = false, firmaE = '', textosE = [], armando = false;
const haciendo = () => armando || ['cola', 'haciendo'].includes(final?.estado), mb = b => `${dec(b / 1048576)} MB`;
function exportar() { pausar(); if (final?.estado === 'listo' && (final.prueba || E.hecho !== JSON.stringify(P))) E.otra = true; viendo = true; firmaE = ''; pintarExportar(); }
// Cómo se manda: como video (se ve en el chat) o como archivo (sin límite de 64 MB). Si WhatsApp no deja lo primero, se avisa.
function envio(f) {
  const video = f.tipo === 'video', pesa = f.bytes > INFO.comoVideo, nada = f.bytes > INFO.maxEnvio, como = pesa ? 'archivo' : E.como, tope = Math.round(INFO.comoVideo / 1048576);
  const aviso = nada ? `Pesa ${mb(f.bytes)} y el bot puede enviar hasta ${Math.round(INFO.maxEnvio / 1048576)} MB. Descárgalo o expórtalo con menos calidad.` : !video ? '' : pesa ? `WhatsApp no deja enviarlo como video porque pesa más de ${tope} MB. Irá como archivo. Si lo quieres como video, expórtalo con menos calidad.` : f.sinVideo && como === 'archivo' ? 'WhatsApp no aceptó enviarlo como video, así que lo cambié a archivo. Vuelve a tocar el botón de enviar.' : '';
  const op = (v, n) => `<button data-e="como" data-v="${v}" class="${como === v ? 'on' : ''}" aria-pressed="${como === v}" ${v === 'video' && pesa ? 'disabled' : ''}>${n}</button>`;
  const env = (a, n) => { const e = f.enviado[video && como === 'archivo' ? `${a}-archivo` : a]; return `<button class="btn ${e ? 'b' : ''}" data-e="enviar" data-v="${a}" ${e ? 'disabled' : ''}>${ic(e === 'listo' ? 'ok' : 'manda')}${e === 'listo' ? 'Enviado' : e ? 'Enviando…' : n}</button>`; };
  return `${video && !nada ? `<p class="l">Enviar por WhatsApp como</p><div class="op">${op('video', 'Video')}${op('archivo', 'Archivo')}</div>${aviso ? '' : `<p>${como === 'video' ? 'Se ve directo en el chat.' : 'Llega como documento, con la calidad exacta. Hay que abrirlo para verlo.'}</p>`}` : ''}${aviso ? `<p class="ojo" role="alert">${aviso}</p>` : ''}<div class="acts"><a class="btn" href="api/final?id=${f.id}&bajar=1" download>${ic('descarga')}Descargar</a>${nada ? '' : `${INFO.grupo ? env('grupo', `Enviar a «${esc(INFO.grupo.slice(0, 28))}»`) : ''}${env('privado', 'Enviar a mi privado')}`}<button class="btn b" data-e="otra">Exportar otra vez</button></div>`;
}
function pintarExportar() {
  if (!viendo) return; const f = final, listoF = f?.estado === 'listo' && !E.otra, firma = JSON.stringify([haciendo(), armando, f?.id, f?.estado, f?.enviado, E.corto, E.tipo, E.otra]);
  if (firma === firmaE) { const b = $('pbar'); if (b && f) { b.style.width = `${armando ? 0 : f.avance}%`; $('ptx').textContent = armando ? 'Preparando los textos…' : f.estado === 'cola' ? `Esperando turno${f.delante > 1 ? ` (hay ${f.delante - 1} antes)` : ''}…` : `${f.avance} %`; } return; } firmaE = firma;
  if (haciendo()) { modal(`<h2>${E.prueba ? 'Preparando la vista previa' : 'Haciendo tu video'}</h2><p id="ptx">Empezando…</p><div class="pr"><i id="pbar" style="width:0"></i></div><p>Puedes cambiar de aplicación: el bot sigue trabajando.</p><div class="acts"><button class="btn b" data-e="cancelar">Cancelar</button></div>`, null); return; }
  if (listoF) {
    const src = `api/final?id=${f.id}`;
    modal(`<h2>${f.prueba ? 'Vista previa exacta' : '¡Tu video está listo!'}</h2>${f.tipo === 'audio' ? `<audio controls src="${src}"></audio>` : `<video controls playsinline ${f.prueba ? 'autoplay' : ''} src="${src}"></video>`}${f.prueba ? '<p>Así quedará, pero con más calidad.</p><div class="acts"><button class="btn" data-e="otra">Exportar</button></div>' : `<p>${reloj(f.dur)} · ${f.tipo === 'audio' ? 'MP3' : `${f.W}×${f.H}`} · ${mb(f.bytes)}</p>${f.tipo === 'video' ? `<input class="t" style="margin-top:12px" id="pie" maxlength="600" placeholder="Texto para acompañarlo (opcional)" aria-label="Texto que acompaña al video" value="${esc(E.pie)}">` : ''}<div id="envio">${envio(f)}</div>`}`, null); return;
  }
  const error = f?.estado === 'error' && !E.otra ? '<p style="color:var(--main)">No se pudo hacer el video. Prueba otra vez; si sigue igual, quita lo último que añadiste.</p>' : '', o = (k, v, n, s) => `<button data-e="op" data-k="${k}" data-v="${v}" class="${String(E[k]) === String(v) ? 'on' : ''}">${n}</button>`;
  modal(`<h2>Exportar</h2>${error}<p class="l">Qué quieres</p><div class="op">${o('tipo', 'video', 'Video')}${o('tipo', 'audio', 'Solo el sonido (MP3)')}</div>${E.tipo === 'video' ? `<p class="l">Calidad</p><div class="op">${o('corto', 480, 'Ligera')}${o('corto', 720, 'Alta')}${o('corto', 1080, 'Máxima')}</div>` : ''}<p>Dura ${reloj(Ti.total)}. Al terminar eliges si descargarlo o enviarlo.</p><div class="acts"><button class="btn" data-e="hacer">Exportar</button><button class="btn b" data-e="prueba">Vista previa exacta</button></div>`, null);
}
async function hacer(prueba) {
  if (haciendo()) return; armando = true; E.hecho = JSON.stringify(P); E.prueba = prueba; E.otra = false; pintarExportar(); const corto = prueba ? 360 : E.corto, d = copia(P); textosE = [];
  try {
    const { W: an } = M.medidas(P, MED, corto); d.capas = d.capas.filter(c => c.t0 < Ti.total && (c.tipo !== 'texto' || c.txt.trim()));
    if (E.tipo === 'video' || prueba) for (const c of d.capas) if (c.tipo === 'texto') { await document.fonts.load(`${PESO[c.fuente] || 400} 40px "${c.fuente}"`, c.txt).catch(() => {}); c.m = await mandarDibujo(dibujarTexto(c, an, M.mayorZ(c))); textosE.push(c.m); }
    await api('api/exportar', { proyecto: d, corto, tipo: prueba ? 'video' : E.tipo, prueba }); armando = false; recibir(await api('api/estado')); sondear(); const mios = textosE; (async () => { while (haciendo()) await dormir(1000); if (mios.length) api('api/quitar', { id: mios }).catch(() => {}); })();
  } catch (e) { armando = false; firmaE = ''; if (textosE.length) api('api/quitar', { id: textosE }).catch(() => {}); if (vivo) { E.otra = true; pintarExportar(); } falla(e); }
}
const EX = {
  como: d => { E.como = d.v; $('envio').innerHTML = envio(final); },
  op: d => { E[d.k] = d.k === 'corto' ? +d.v : d.v; E.otra = true; pintarExportar(); }, hacer: () => hacer(false), prueba: () => hacer(true), otra: () => { E.otra = true; pintarExportar(); }, cancelar: async () => { try { await api('api/cancelar', {}); E.otra = true; recibir(await api('api/estado')); } catch (e) { falla(e); } },
  enviar: async (d, b) => { let mal = false; E.pie = $('pie')?.value || ''; b.disabled = true; b.textContent = 'Enviando…'; try { await api('api/enviar', { id: final.id, a: d.v, pie: E.pie, ...(final.tipo === 'video' && { como: final.bytes > INFO.comoVideo ? 'archivo' : E.como }) }); decir(d.v === 'grupo' ? 'Enviado al grupo' : 'Te lo mandé al privado'); } catch (e) { falla(e); mal = true; } firmaE = ''; try { const r = await api('api/estado'); if (mal && r.final?.sinVideo) E.como = 'archivo'; recibir(r); } catch (e) { falla(e); } },
};

/* ---------- Arranque ---------- */
function armar() {
  const b = (a, i, n, x = '') => `<button class="ib" ${x} data-a="${a}" aria-label="${n}">${ic(i)}</button>`;
  $('todo').innerHTML = `<div id="app"><header>${b('des', 'des', 'Deshacer', 'id="des"')}${b('re', 're', 'Rehacer', 'id="re"')}<button class="btn" id="exp" data-a="exp">Exportar</button></header>
  <div id="visor"><canvas id="lienzo"></canvas><div class="gira" id="gira" hidden></div><div id="caja" hidden></div><div id="asa" hidden></div><div class="guia" id="gx" hidden style="left:50%"></div><div class="guia" id="gy" hidden style="top:50%"></div><div id="vacio"><h1>Haz tu video</h1><p>Elige videos o fotos de tu galería. Puedes añadir varios a la vez.</p><button class="btn" data-a="video">${ic('mas')}Elegir de la galería</button><button class="btn b" data-a="h:video">Buscar en YouTube</button></div><div id="carga" hidden></div></div>
  <div id="mandos"><div><span id="reloj"></span>${b('kf', 'punto', 'Poner punto de animación', 'id="kf" hidden')}</div><button class="ib" id="ver" data-a="ver" aria-label="Reproducir">${ic('play')}</button><div>${b('menos', 'menos', 'Alejar la línea de tiempo')}${b('mas', 'mas', 'Acercar la línea de tiempo')}${b('llena', 'llena', 'Pantalla completa')}</div></div>
  <div id="marco"><div id="linea"><div id="pistas"><div id="regla"></div></div></div><div id="aguja"></div></div><div id="barra" role="toolbar" aria-label="Herramientas"></div><div id="hoja" hidden></div></div>`;
  const v = $('visor'), L = $('linea'); v.addEventListener('pointerdown', tocar); v.addEventListener('pointermove', mover); for (const n of ['pointerup', 'pointercancel']) v.addEventListener(n, soltarDedo);
  L.addEventListener('pointerdown', tomar); addEventListener('pointermove', arrastrar); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (arrastre?.p === e.pointerId) terminarArrastre(); });
  L.addEventListener('scroll', () => { if (arrastre || Math.abs(L.scrollLeft - esperado) < 1.5) return; if (anda) { if (!L.tocada) return; pausar(); } esperado = L.scrollLeft; t = lim(L.scrollLeft / pps, 0, Ti.total); pedir(); }, { passive: true });
  let dosD = null; const sep = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); L.addEventListener('touchstart', e => { L.tocada = true; if (e.touches.length === 2) { dosD = { d: sep(e), pps }; pausar(); } }, { passive: true }); L.addEventListener('touchmove', e => { if (arrastre) e.preventDefault(); if (dosD && e.touches.length === 2) { e.preventDefault(); zoomLinea(dosD.pps * sep(e) / dosD.d); } }, { passive: false }); for (const n of ['touchend', 'touchcancel']) L.addEventListener(n, e => { if (e.touches.length < 2) dosD = null; if (!e.touches.length) setTimeout(() => { L.tocada = false; }, 600); });
  L.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoomLinea(pps * Math.exp(-e.deltaY / 300)); return; } L.tocada = true; setTimeout(() => { L.tocada = false; }, 300); if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey) { e.preventDefault(); L.scrollLeft += e.deltaY; } }, { passive: false });
  new ResizeObserver(() => { medirVisor(); }).observe(v); new ResizeObserver(() => linea()).observe(L);
}
document.addEventListener('click', e => {
  const d = e.target.closest('[data-d]'); if (d && dibujo) return alDibujo(d.dataset.d); const x = e.target.closest('[data-e]'); if (x && !x.disabled) return EX[x.dataset.e](x.dataset, x); const m = e.target.closest('[data-m]'); if (m) { const f = alCerrarDlg; alCerrarDlg = null; $('dlg').close(); return f?.(m.dataset.m); }
  const op = e.target.closest('[data-op]'); if (op) { const v = op.dataset.v; cambiar(op.dataset.op, op.dataset.op === 'vel' ? +v : v); hecho(); abrirHoja(hojaActual); return; } const un = e.target.closest('[data-un]'); if (un) { elegir('clip', un.dataset.un); return abrirHoja('tr'); }
  const b = e.target.closest('[data-a]'); if (b) { if (b.disabled) return; const a = b.dataset.a; if (a.startsWith('h:')) return abrirHoja(a.slice(2)); return A[a](b.dataset, b); } const it = e.target.closest('.it'); if (it) { if (!e.target.closest('.a')) { pausar(); if (sel?.id === it.dataset.id) { if (it.dataset.k === 'capa' && obj()?.tipo === 'texto') abrirHoja('texto'); } else elegir(it.dataset.k, it.dataset.id); } return; } if (e.target.closest('#linea') && sel) elegir(null);
});
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'fm') buscarYT(); if (e.target.id === 'fst') buscarStickers(); if (e.target.id === 'fvo') crearVoz(); });
document.addEventListener('input', e => { if (e.target.closest('[data-oye]')) OYE.currentTime = +e.target.value; });
document.addEventListener('input', e => { const p = e.target.dataset?.p; if (!p) return; const c = e.target, v = c.type === 'checkbox' ? c.checked : c.type === 'range' ? +c.value : c.value; cambiar(p, v); if (c.type === 'range') c.previousElementSibling.textContent = FMT[c.dataset.f](v); recalcular(); if (/^(vel|tr|@parte|@largo)/.test(p) || p === 'txt') linea(); pedir(); });
document.addEventListener('change', e => { const c = e.target; if (c.dataset.fr) { const f = P.subs.frases[+c.dataset.fr]; if (c.value.trim()) f.p = Subs.repartir(c.value, f.t0, f.t1, f.p); else c.value = Subs.texto(f); return hecho(); } if (c.id === 'elige') { const l = [...c.files]; if (l.length) alElegir(l); return; } if (c.dataset.num) { const o = obj(), m = MED[o.m], v = parseFloat(c.value), n = c.dataset.num; if (Number.isFinite(v)) { const foto = !m || m.tipo === 'imagen'; if (n === 't0') { if (sel.k === 'capa') { const l = o.t1 - o.t0; o.t0 = lim(v, 0, 600); o.t1 = o.t0 + l; } else o.t0 = lim(v, 0, 600); } else if (n === 't1') { o.t1 = Math.max(o.t0 + 0.1, v); if (!foto) { o.t1 = Math.min(o.t1, o.t0 + (m.dur - o.ini) / o.vel); o.fin = o.ini + (o.t1 - o.t0) * o.vel; } } else if (n === 'ini') o.ini = lim(v, 0, o.fin - 0.1); else o.fin = lim(v, o.ini + 0.1, foto ? 600 : m.dur); } hecho(); return abrirHoja(hojaActual); } if (c.dataset.p) { hecho(); if (hojaActual && c.type !== 'range' && c.id !== 'tx') abrirHoja(hojaActual); else if (/^(borde|fondo)$/.test(c.dataset.p)) abrirHoja(hojaActual); } });
$('dlg').addEventListener('close', () => { viendo = false; if (final?.estado !== 'listo') E.otra = false; const f = alCerrarDlg; alCerrarDlg = null; f?.(''); $('dlg').innerHTML = ''; });
document.addEventListener('keydown', e => { if (!vivo || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('dlg').open) return; if (rc) { if (e.key === 'Escape') finRecorte(); else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') ponerRecorte(); return; } const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (k === ' ' && e.target.tagName !== 'BUTTON') A.ver(); else if (c && k === 'z') (e.shiftKey ? A.re : A.des)(); else if (c && k === 'y') A.re(); else if ((k === 'delete' || k === 'backspace') && sel) borrarSel(); else if (k === 's' && !c && sel) A.dividir(); else if (k === 'arrowleft') irA(t - (e.shiftKey ? 1 : 1 / 30)); else if (k === 'arrowright') irA(t + (e.shiftKey ? 1 : 1 / 30)); else if (k === 'escape') { if (hojaActual) cerrarHoja(); else elegir(null); } else return; e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (grabando) pararGrabar(); pausar(); } else pedir(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('llena')) { document.body.classList.remove('llena'); setTimeout(medirVisor, 60); } });
document.fonts?.addEventListener('loadingdone', () => { letras.clear(); Subs.olvidar(); pedir(); }); addEventListener('hashchange', () => { if (location.hash.startsWith('#clave=')) location.reload(); });
addEventListener('beforeunload', e => { if (vivo && Object.values(MED).some(m => m.estado === 'subiendo')) e.preventDefault(); });
if (document.documentElement.hasAttribute('data-vivo')) (async () => {
  const c = /^#clave=([0-9a-f]+)$/.exec(location.hash)?.[1]; let entro = false;
  try {
    if (c) { history.replaceState(null, '', '/'); try { await api('api/entrar', { clave: c }, { inicio: true }); entro = true; } catch (e) { if (e.status !== 401) throw e; } }
    let r; try { r = await api('api/estado?todo=1', null, { inicio: true }); } catch (e) { if (e.status !== 401) throw e; return entro ? fin('Tu navegador no guardó la sesión', `Copia el enlace y ábrelo en Chrome, sin modo incógnito. ${OTRO}`) : fin('Este enlace ya no sirve', `Ya se usó o pasaron más de 10 minutos. ${OTRO}`); }
    INFO = r; MED = Object.fromEntries(r.medios.map(m => [m.id, m])); vivo = true; armar(); if (r.proyecto?.clips) { P = { ...nuevo(), ...r.proyecto }; const hay = x => x.tipo === 'texto' || x.tipo === 'censura' || MED[x.m]; for (const k of ['clips', 'capas', 'audios']) P[k] = P[k].filter(hay); }
    recalcular(); hist = [JSON.stringify(P)]; hp = 0; medirVisor(); pintarTodo(); recibir(r); sondear(); if (r.proyecto?.clips?.length) decir('Sigues donde lo dejaste');
  } catch (e) { if (e.message) fin('No se pudo abrir', e.message); }
})(); else fin('Editor de video', OTRO);
