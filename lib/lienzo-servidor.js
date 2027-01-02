const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { deflateRawSync, inflateRawSync } = require('node:zlib');
const http = require('node:http');
const { randomBytes, createHash } = require('node:crypto');
const { createCanvas, loadImage, ImageData } = require('@napi-rs/canvas');
const { WebSocketServer } = require('ws');
const M = require('../panel/lienzo-motor');
const { nombreLimpio } = require('./lienzo-nombre');
const Discord = require('./lienzo-discord');

// Lienzo comunitario. Corre en su propio proceso (lo abre lib/lienzo.js) para que mucha gente dibujando no frene el bot.
// Solo escucha en un socket del disco; a internet sale a través del bot, en su subdominio.
// El servidor manda: ordena los trazos, los dibuja con el mismo motor que la página y guarda cada cuadro como PNG.
const { CUADRO, LADO, LINEA, CAPAS } = M;
const motor = M.crear(createCanvas);
const SESION_MS = 60 * 24 * 3600e3;
const GALLETA = '__Host-lienzo';
const LIBRE_MINIMO = 1e9;
const HORA = 3600e3;
const ZONA = 'America/Bogota'; // la misma hora que el resto del bot
const enZona = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(t).map(x => [x.type, x.value])); return { dia: `${p.year}-${p.month}-${p.day}`, hora: +p.hour, reloj: `${p.hour}${p.minute}${p.second}` }; };
const TOPE = { cuadros: 200, acciones: 60, porPersona: 60, conectados: 150, pestanas: 3, zona: 2048, zonas: 2, mensaje: 9e6, capas: 20, carpetas: 10, capasTotal: 2000, imagen: 8e6, pixeles: 60e6 };
const NIVELES = Math.log2(LINEA); // miniaturas: el último nivel es el lienzo entero en un cuadro

const resumen = x => createHash('sha256').update(String(x)).digest('hex');
const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const escribir = (f, x) => { fs.writeFileSync(`${f}.tmp`, typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)); fs.renameSync(`${f}.tmp`, f); };
const tipoImagen = b => (b.length > 32 && b.readUInt32BE(0) === 0x89504e47 ? 'png' : b.length > 32 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '');
// Medidas que dice el propio archivo, para no abrir uno que ocupe muchísimo una vez descomprimido
function medidasDe(b, tipo) {
  if (tipo === 'png') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const t = b.toString('latin1', 12, 16);
  if (t === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return t === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : [Infinity, Infinity];
}

const PUNTOS = CUADRO * CUADRO;
const empaquetar = (...l) => deflateRawSync(Buffer.concat(l.map(x => Buffer.from(x.buffer, x.byteOffset, x.byteLength))), { level: 1 });
const desempaquetar = b => { const x = inflateRawSync(b); return x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength); };
const fotoDe = x => new Uint32Array(x.getImageData(0, 0, CUADRO, CUADRO).data.buffer);
// ¿Se nota el cambio entre dos puntos? Volver a pintar lo mismo encima no cuenta.
const distinto = (a, b) => { if (a === b) return false; const p = a >>> 24, q = b >>> 24; if (Math.abs(p - q) > 2) return true; for (let s = 0; s < 24; s += 8) if (Math.abs(((a >>> s) & 255) * p - ((b >>> s) & 255) * q) > 765) return true; return false; };

// Autores de un cuadro: a cada punto, el número de quien lo pintó. Si tapó algo de otra persona, bp y ba guardan qué había debajo y de quién era
// (NADIE: no se sabe). Se comparten entre copias: antes de escribir en ellos hay que pasar por debajoDe.
const NADIE = 65535, copiaAu = au => Object.assign(au.slice(), au.ba && { bp: au.bp, ba: au.ba });
const debajoDe = au => { au.bp = au.bp ? au.bp.slice() : new Uint32Array(PUNTOS); au.ba = au.ba ? au.ba.slice() : new Uint16Array(PUNTOS); return au; };
const empaquetarAu = au => (au.ba?.some(Boolean) ? empaquetar(au, au.bp, au.ba) : empaquetar(au));
const desempaquetarAu = b => { const x = desempaquetar(b), au = new Uint16Array(x, 0, PUNTOS); return x.byteLength > PUNTOS * 2 ? Object.assign(au, { bp: new Uint32Array(x, PUNTOS * 2, PUNTOS), ba: new Uint16Array(x, PUNTOS * 6, PUNTOS) }) : au; };
// Entre dos puntos: k = 1 es a, k = 0 es b
const mezclar = (a, b, k) => { const p = (a >>> 24) * k, q = (b >>> 24) * (1 - k), t = p + q; if (t < 0.5) return 0; let r = Math.round(t) << 24; for (let s = 0; s < 24; s += 8) r |= Math.min(255, Math.round((((a >>> s) & 255) * p + ((b >>> s) & 255) * q) / t)) << s; return r >>> 0; };

const PANEL = path.join(__dirname, '..', 'panel');
function crear(carpeta, { ahora = Date.now, guardarCada = 5000, alEntrar = null, alPedirEnvio = null, duenos = null, alRecuperar = null, alUsar = null, pedirDiscord } = {}) {
  const D = n => path.join(carpeta, n), CUADROS = D('cuadros'), HISTORIA = D('historia'), MINIS = D('minis'), AUTORES = D('autores'), OCULTOS = D('ocultos'), FOTOS = D('fotos'), COPIAS = D('copias'), STICKERS = D('stickers');
  for (const d of [CUADROS, HISTORIA, MINIS, AUTORES, OCULTOS, FOTOS, COPIAS]) fs.mkdirSync(d, { recursive: true });
  const archivo = k => path.join(CUADROS, `${k.replaceAll('/', '_')}.png`), historia = k => path.join(HISTORIA, k.replaceAll('/', '_')), archivoAutores = k => path.join(AUTORES, `${k.replaceAll('/', '_')}.bin`);
  const estado = leer(D('estado.json'), {}), sesiones = leer(D('sesiones.json'), {}), gente = leer(D('gente.json'), {}), zonas = leer(D('zonas.json'), []);
  // Cada persona tiene un número corto: con él se apunta, punto por punto, quién pintó lo que se ve
  // Quien heredó dibujos de otro registro conserva también sus números (p.tb): numero[] lleva cualquiera de ellos al suyo, y no hay que tocar los dibujos
  const quien = [], numero = new Uint16Array(65536), numerosDe = i => [i, ...(gente[quien[i]]?.tb || [])];
  const numerar = () => { quien.length = 0; for (let i = 0; i < 65536; i++) numero[i] = i; for (const [u, p] of Object.entries(gente)) if (p.i) for (const i of [p.i, ...(p.tb || [])]) { quien[i] = u; numero[i] = p.i; } }; numerar();
  const ahoraEs = u => Object.keys(gente).find(k => gente[k].fue?.includes(u)) || u; // un registro que se unió a otro
  const indice = u => { const p = gente[u]; if (!p) return 0; if (!p.i) { p.i = Math.max(1, quien.length); quien[p.i] = u; escribir(D('gente.json'), gente); } return p.i; };
  const nombreDe = u => gente[u]?.n || gente[u]?.tel || 'Sin nombre';
  const leerAutores = f => { try { return desempaquetarAu(fs.readFileSync(f)); } catch { return new Uint16Array(PUNTOS); } };
  let n = (estado.n || 0) + (estado.limpio ? 0 : 1000); // tras un corte, los números nuevos no repiten los que se perdieron
  const ver = new Map(Object.entries(estado.ver || {}));
  for (const f of fs.readdirSync(CUADROS)) { const k = f.replace('.png', '').replaceAll('_', '/'); if (f.endsWith('.png') && (!estado.limpio || !ver.has(k))) ver.set(k, n); }

  /* ---- Capas, de abajo arriba. Sin dueño (u: '') son comunes: pinta cualquiera. Las demás son de quien las creó. ---- */
  const capas = leer(D('capas.json'), null) || { sig: CAPAS.length, l: CAPAS.map((x, id) => ({ id, n: x, u: '', op: 1, m: 'normal' })) }, PAPELERA = 7 * 24 * HORA; let base = new Map(), basePublica = new Map();
  const vivas = () => capas.l.filter(c => !c.x), capaDe = id => capas.l.find(c => c.id === id && !c.x), ocupadas = new Set();
  const clavesDe = id => [...ver.keys()].filter(k => k.startsWith(`${id}/`));
  // Capas privadas: solo las ve quien las creó. A nadie más se le manda nada de ellas, ni que existen.
  const privadas = new Map(), laVe = (u, id) => { const d = privadas.get(id); return !d || d === u; }, veClave = (u, k) => !privadas.size || laVe(u, parseInt(k)), publicas = () => vivas().filter(c => !c.priv);
  // Carpetas (car): las de dentro (en) son de la misma persona y van seguidas, justo debajo de ella. Aquí se deja siempre así.
  const dentroDe = f => capas.l.filter(c => c.en === f.id && !c.x), ordenarCapas = () => {
    const cs = new Map(capas.l.filter(c => c.car).map(c => [c.id, c])), hijas = new Map(); if (!cs.size && !capas.l.some(c => c.en)) return;
    for (const c of capas.l) if (c.en) { const f = cs.get(c.en); if (!f || c.car || f.u !== c.u || (f.x && !c.x)) { delete c.en; continue; } if (!hijas.has(f)) hijas.set(f, []); hijas.get(f).push(c); if (f.priv) { c.priv = 1; delete c.ab; } }
    capas.l = capas.l.flatMap(c => (c.en ? [] : [...(hijas.get(c) || []), c]));
  };
  const guardarCapas = () => { ordenarCapas(); privadas.clear(); for (const c of capas.l) if (c.priv) privadas.set(c.id, c.u); base = M.bases(vivas()); basePublica = M.bases(publicas()); escribir(D('capas.json'), capas); }; guardarCapas();
  const puedePintar = (u, id) => { const c = capaDe(id); return !!c && !c.car && !ocupadas.has(id) && (!c.u || c.u === u || !!c.ab); };
  let pausa = !!estado.pausa, sinEspacio = false;
  escribir(D('estado.json'), { n, ver: Object.fromEntries(ver), pausa, limpio: false });

  /* ---- Cuadros en memoria: el dibujo de ahora, el de antes de las últimas acciones y esas acciones ---- */
  const cuadros = new Map(), sucios = new Set(), minis = new Set(), acciones = new Map(); // id -> { o, u, imgs, ks, no }
  const vacio = () => createCanvas(CUADRO, CUADRO).getContext('2d');
  const copia = c => { const x = vacio(); x.drawImage(c.canvas, 0, 0); return x; };
  async function traer(k) {
    let q = cuadros.get(k); if (q) { cuadros.delete(k); cuadros.set(k, q); return q; }
    const x = vacio(); if (ver.has(k) && fs.existsSync(archivo(k))) x.drawImage(await loadImage(await fs.promises.readFile(archivo(k))), 0, 0);
    if ((q = cuadros.get(k))) return q; q = { x, au: leerAutores(archivoAutores(k)), px: null, base: null, auBase: null, ids: [], png: null }; cuadros.set(k, q); return q;
  }
  // Pinta con f y apunta de quién es cada punto que cambió. Lo que queda vacío no es de nadie; borrar a medias no cambia el dueño.
  // Cada quien solo borra lo suyo: si una acción que borra deja más vacío un punto de otra persona (o de nadie conocido), ese punto vuelve a como estaba.
  const quita = o => o.m === 'borrar' || !!o.partes?.some(p => p.m === 'borrar');
  // Al borrar encima de lo que se había tapado, eso vuelve a verse: nadie pierde su dibujo porque otra persona pinte encima y borre.
  function conAutor(x, au, a, antes, f) {
    antes ||= fotoDe(x); f(); let px = fotoDe(x), mio = false; const i = indice(a.u), borra = a.o.h === 'img' ? a.o.partes.every(p => p.m === 'borrar') : a.o.m === 'borrar', debajo = () => { if (!mio) { debajoDe(au); mio = true; } }; a.ajeno = a.corrige = false;
    if (quita(a.o)) {
      for (let j = 0; j < PUNTOS; j++) {
        const p = antes[j] >>> 24, q = px[j] >>> 24; if (q >= p) continue; if (!a.o.tot && numero[au[j]] !== i) { px[j] = antes[j]; a.ajeno = a.corrige = true; continue; } if (!au.ba?.[j]) continue;
        debajo(); a.corrige = true; const b = au.bp[j], v = q / p > 0.04 ? mezclar(antes[j], b, q / p) : b; if (distinto(v, b)) px[j] = v; else { px[j] = b; au[j] = au.ba[j] === NADIE ? 0 : au.ba[j]; au.ba[j] = 0; antes[j] = b; }
      }
      if (a.corrige) { x.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), CUADRO, CUADRO), 0, 0); px = fotoDe(x); }
    }
    for (let j = 0; j < PUNTOS; j++) if (antes[j] !== px[j]) {
      if (!(px[j] >>> 24)) { au[j] = 0; if (au.ba?.[j]) { debajo(); au.ba[j] = 0; } } else if (!borra && distinto(antes[j], px[j])) {
        if (numero[au[j]] !== i) { if (antes[j] >>> 24) { debajo(); au.bp[j] = antes[j]; au.ba[j] = au[j] || NADIE; } else if (au.ba?.[j]) { debajo(); au.ba[j] = 0; } } au[j] = i;
      }
    } return px;
  }
  // fija: ya no se puede deshacer, porque en algún cuadro quedó mezclada con lo de debajo
  let pixeles = 0;
  const gruposFijos = new Set(), grupoDe = a => a.o.gr && `${a.u} ${a.o.gr}`;
  function desligar(k, id) { const a = acciones.get(id); if (!a) return; a.fija = true; if (a.o.gr) { gruposFijos.add(grupoDe(a)); if (gruposFijos.size > 5000) gruposFijos.delete(gruposFijos.values().next().value); } a.ks = a.ks.filter(y => y !== k); if (!a.ks.length) { acciones.delete(id); pixeles -= a.peso; } }
  const soltar = (k, q) => { for (const id of q.ids) desligar(k, id); cuadros.delete(k); };
  // Las acciones más viejas de un cuadro pasan a ser parte del fondo
  function hornear(k, hasta) { const q = cuadros.get(k); while (q?.ids.length && (hasta ? q.ids[0] <= hasta : q.ids.length > TOPE.acciones)) { const id = q.ids.shift(), a = acciones.get(id); if (a && !a.no) conAutor(q.base, q.auBase, a, null, () => motor.aplicar(a.o, () => q.base, a.imgs, { solo: k })); desligar(k, id); } }
  function aligerar() { if (cuadros.size <= TOPE.cuadros) return; for (const [k, q] of cuadros) { if (cuadros.size <= TOPE.cuadros) break; if (!sucios.has(k)) soltar(k, q); } }
  const marcar = k => { ver.set(k, n); sucios.add(k); let [, x, y] = M.partirClave(k); for (let l = 1; l <= NIVELES; l++) { x >>= 1; y >>= 1; minis.add(`${l}/${x}/${y}`); } nuevos.add(k); };
  const nuevos = new Set(); // cuadros cambiados que aún no saben quienes están mirando a otro lado
  // El cuadro desde el fondo con sus acciones, menos las de alguien si se pide
  function repetir(k, q, menos) {
    const x = q.base ? copia(q.base) : vacio(), au = q.auBase ? copiaAu(q.auBase) : new Uint16Array(PUNTOS); let px = null;
    for (const id of q.ids) { const a = acciones.get(id); if (a && !a.no && a.u !== menos) px = conAutor(x, au, a, px, () => motor.aplicar(a.o, () => x, a.imgs, { solo: k })); } return { x, au, px };
  }
  function rehacer(k, q) {
    Object.assign(q, repetir(k, q), { png: null }); marcar(k);
  }

  // Todo lo que cambia el dibujo pasa por aquí, de uno en uno
  // Lo de la dueña va antes; tras cuatro seguidos suyos pasa uno de los demás, para que nadie se quede parado.
  const primero = [], cola = []; let espera = 0, seguidos = 0, andando = false;
  const enFila = (f, u) => new Promise((bien, mal) => { espera++; (gente[u]?.duena ? primero : cola).push({ f, bien, mal }); if (!andando) despachar(); });
  async function despachar() {
    andando = true; await null;
    while (primero.length || cola.length) {
      const suyo = primero.length && (seguidos < 4 || !cola.length), t = suyo ? primero.shift() : cola.shift(); seguidos = suyo ? seguidos + 1 : 0;
      let v, e, mal = false; try { v = await t.f(); } catch (x) { mal = true; e = x; } espera--; if (mal) t.mal(e); else t.bien(v);
      await new Promise(setImmediate); // aquí se leen los mensajes que hayan llegado mientras tanto
    } andando = false;
  }
  // jefa: está la dueña, y guardar se reparte en ratitos · usan: hay alguien dentro, y el lienzo pide más prioridad
  let jefa = false, usan = false; const mirarQuien = () => { const l = [...wss.clients].filter(c => c.readyState === 1), v = l.length > 0; jefa = l.some(c => gente[c.u]?.duena); if (v !== usan) { usan = v; alUsar?.(v); } };

  async function hacer(u, o, imgs) {
    if (!puedePintar(u, o.c)) return null;
    const trazo = o.h === 'trazo' ? motor.trazoDe(o) : null, ks = trazo ? [...trazo.hojas.keys()] : motor.tocados(o); if (!ks.length) return null;
    const ex = zonas.filter(z => z.u !== u && !z.abierta).map(z => [z.x, z.y, z.w, z.h]); if (ex.length) o.ex = ex;
    const qs = new Map(), ajenos = []; let aj = 0; for (const k of ks) qs.set(k, await traer(k));
    const id = ++n, a = { o, u, imgs, ks: [...ks], peso: o.partes?.reduce((s, p) => s + p.w * p.h, 0) || 0 };
    for (const [k, q] of qs) { if (!q.base) { q.base = copia(q.x); q.auBase = copiaAu(q.au); } q.png = null; q.px = conAutor(q.x, q.au, a, q.px, () => motor.aplicar(o, () => q.x, imgs, { trazo, solo: k })); if (a.corrige) ajenos.push(k); if (a.ajeno) aj = 1; }
    acciones.set(id, a); pixeles += a.peso;
    const av = versiones(ks); for (const k of ajenos) av[k] = -1; // -1: ahí se respetó o reapareció algo de otra persona y la página tiene que volver a pedir ese cuadro
    // cómo iba cada cuadro: así la página sabe si se perdió algo
    for (const [k, q] of qs) {
      q.ids.push(id); marcar(k);
      hornear(k);
    }
    while (pixeles > TOPE.pixeles) { const v = [...acciones].find(([, b]) => b.peso); if (!v) break; for (const k of [...v[1].ks]) hornear(k, v[0]); }
    const p = gente[u]; if (p && !privadas.has(o.c)) { p.t = ahora(); const [, X, Y] = M.partirClave(ks[0]), q = o.pts || [o.partes[0].x + o.partes[0].w / 2, o.partes[0].y + o.partes[0].h / 2]; p.en = [Math.round(q[0]), Math.round(q[1])]; if (Math.abs(p.en[0] - X * CUADRO) > LADO) p.en = [X * CUADRO, Y * CUADRO]; genteSucia = true; }
    if (!privadas.has(o.c)) apuntar(u, ks); aligerar();
    return { id, ks, av, ...(aj && { aj }) };
  }
  // Deshacer o rehacer lo último de una persona. Se rehacen los cuadros sin esa acción: lo que pintaron otros encima se queda.
  // id: solo esa acción, aunque no sea la última (para volver a editar una forma)
  function deshacer(u, otraVez, id) {
    const suyas = [...acciones].filter(([, a]) => a.u === u && !a.fija && capaDe(a.o.c) && !gruposFijos.has(grupoDe(a))).slice(-TOPE.porPersona), a = id ? suyas.find(([i, x]) => i === id && !!x.no === !!otraVez) : otraVez ? suyas.find(([, x]) => x.no && x.no === Math.max(...suyas.map(([, y]) => y.no || 0))) : suyas.findLast(([, x]) => !x.no);
    if (!a) return null; const [, x] = a, todas = x.o.gr ? [...acciones.values()].filter(y => grupoDe(y) === grupoDe(x)) : [x], no = otraVez ? 0 : ++n, ks = new Set(); for (const y of todas) { y.no = no; for (const k of y.ks) ks.add(k); }
    n++; for (const k of ks) { const q = cuadros.get(k); if (q) rehacer(k, q); } return [...ks];
  }
  // Quien editaba una forma se fue sin confirmarla: vuelve a estar como antes
  async function dejarForma(c) { const id = c.edita; if (!id) return; c.edita = 0; const ks = await enFila(() => deshacer(c.u, true, id), c.u); if (ks) mandarVersiones('rep', ks); }
  const olvidarRehacer = u => { for (const a of acciones.values()) if (a.u === u && a.no) a.fija = true; };
  function deshacerTodo(u) { // moderación: quita todo lo reciente de alguien
    const ks = new Set(); for (const [, a] of acciones) if (a.u === u && !a.no) { a.no = ++n; a.fija = true; for (const k of a.ks) ks.add(k); } n++;
    for (const k of ks) { const q = cuadros.get(k); if (q) rehacer(k, q); } return [...ks];
  }

  /* ---- Quién pintó dónde (solo para la moderación) ---- */
  let apuntes = [], genteSucia = false;
  const apuntar = (u, ks) => { const t = Math.round(ahora() / 60000), c = [...new Set(ks.map(k => k.slice(k.indexOf('/') + 1)))].join(' '), v = apuntes.at(-1); if (v && v[1] === u && v[2] === c && v[0] === t) return; apuntes.push([t, u, c]); };
  function quienes(x, y) {
    const c = `${Math.floor(x / CUADRO)}/${Math.floor(y / CUADRO)}`, r = new Map(); let filas = apuntes;
    for (const f of ['registro.txt', 'registro-1.txt']) { try { filas = filas.concat(fs.readFileSync(D(f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))); } catch {} }
    for (const [t, u, l] of filas) if (l.split(' ').includes(c)) r.set(u, Math.max(r.get(u) || 0, t)); return [...r].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([u, t]) => ({ u, n: nombreDe(u), f: gente[u]?.f || 0, t: t * 60000, no: !!gente[u]?.no }));
  }

  /* ---- Disco. Antes de pisar un cuadro se guarda cómo estaba, una vez por hora: es la máquina del tiempo. ---- */
  function archivar(k) {
    const f = archivo(k), d = historia(k), hay = fs.existsSync(d) ? fs.readdirSync(d).filter(x => x.endsWith('.png')).map(x => parseInt(x)).filter(Number.isFinite).sort((a, b) => a - b) : [];
    if (!fs.existsSync(f)) { if (!hay.length) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '0.png'), ''); } return; } // 0: vacío desde siempre
    const m = Math.floor(fs.statSync(f).mtimeMs); if (hay.length && m - hay.at(-1) < HORA) return;
    fs.mkdirSync(d, { recursive: true }); fs.linkSync(f, path.join(d, `${m}.png`)); if (fs.existsSync(archivoAutores(k))) { fs.rmSync(path.join(d, `${m}.bin`), { force: true }); fs.linkSync(archivoAutores(k), path.join(d, `${m}.bin`)); } hay.push(m);
    // Se aclara: dos días hora a hora, dos semanas día a día, y después una por mes
    let v = null; for (const t of hay.slice(0, -1).reverse()) { const edad = ahora() - t, paso = edad < 48 * HORA ? 0 : edad < 15 * 24 * HORA ? 24 * HORA : 30 * 24 * HORA; if (t && v !== null && v - t < paso) for (const e of ['png', 'bin']) fs.rmSync(path.join(d, `${t}.${e}`), { force: true }); else v = t; }
  }
  let guardando = null;
  function guardar() {
    return guardando ||= (async () => {
      await null; // si no hubiera nada que esperar, terminaría antes de apuntarse en «guardando» y ya no volvería a guardar nunca
      try {
        const { bavail, bsize } = fs.statfsSync(carpeta); sinEspacio = bavail * bsize < LIBRE_MINIMO; if (sinEspacio) return;
        for (const k of [...sucios]) { const q = cuadros.get(k), v = ver.get(k); if (!q) { sucios.delete(k); continue; } const png = await pngDe(k); if (ver.get(k) !== v) continue; archivar(k); escribir(archivoAutores(k), empaquetarAu(q.au)); escribir(archivo(k), png); if (ver.get(k) === v) sucios.delete(k); if (jefa && !apagando) await new Promise(z => setTimeout(z, 15)); } // si alguien pintó mientras tanto, sigue pendiente
        aligerar();
        guardarEstado(false);
      } catch (e) { console.error('[LIENZO] guardar', e.message); } finally { guardando = null; }
    })();
  }
  let huella = '';
  function guardarEstado(limpio) {
    if (chatSucio) { chatSucio = false; escribir(D('chat.json'), chat); }
    if (genteSucia) { genteSucia = false; escribir(D('gente.json'), gente); }
    if (apuntes.length) { fs.appendFileSync(D('registro.txt'), `${apuntes.map(a => JSON.stringify(a)).join('\n')}\n`); apuntes = []; if (fs.statSync(D('registro.txt')).size > 20e6) fs.renameSync(D('registro.txt'), D('registro-1.txt')); }
    const h = `${n}|${pausa}|${limpio}`; if (h !== huella) { huella = h; escribir(D('estado.json'), { n, ver: Object.fromEntries(ver), pausa, limpio }); }
  }
  // Al apagar no hay tiempo para esperas
  function cerrar() { clearInterval(reloj); clearInterval(rapido); clearTimeout(vuelve); atodos({ t: 'actualizar' }); for (const c of wss.clients) if (c.edita) { deshacer(c.u, true, c.edita); c.edita = 0; } for (const k of sucios) { const q = cuadros.get(k); if (!q) continue; try { const png = q.x.canvas.encodeSync('png'); archivar(k); escribir(archivoAutores(k), empaquetarAu(q.au)); escribir(archivo(k), png); } catch (e) { console.error('[LIENZO]', e.message); } } sucios.clear(); for (const k of minis) fs.rmSync(path.join(MINIS, `${k.replaceAll('/', '_')}.png`), { force: true }); guardarEstado(true); wss.close(); for (const c of wss.clients) c.terminate(); servidor.close(); servidor.closeAllConnections(); }

  const versionesDe = k => { const d = historia(k); return (fs.existsSync(d) ? fs.readdirSync(d) : []).filter(x => x.endsWith('.png')).map(x => parseInt(x)).filter(Number.isFinite).sort((a, b) => b - a); };
  // Lo que hay en el cuadro pasa a ser el fondo: lo de antes ya no se deshace
  function asentar(k, q) { for (const id of q.ids) desligar(k, id); q.base = q.auBase = q.px = q.png = null; q.ids = []; }

  /* ---- Ocultar todo lo de una persona, y volver a mostrarlo ----
     En cada punto suyo se pone lo que había debajo: primero se repite lo reciente sin sus trazos y, para lo más viejo,
     se busca en las versiones guardadas la última en que ese punto no era suyo. Se guarda el antes y el después. */
  const carpetaOculta = u => path.join(OCULTOS, String(gente[u].i)), lotesDe = u => numerosDe(gente[u].i).map(i => path.join(OCULTOS, String(i))).filter(d => fs.existsSync(d)).flatMap(d => fs.readdirSync(d).map(l => path.join(d, l))).sort((a, b) => path.basename(b) - path.basename(a)), escondido = i => !!gente[quien[i]]?.oc;
  const hayDe = (au, i) => numerosDe(i).some(z => au.includes(z) || !!au.ba?.includes(z));
  async function ocultarEn(k, u, i, lote) {
    const q = await traer(k), suyas = q.ids.some(id => { const a = acciones.get(id); return a && a.u === u && !a.no; }); if (!suyas && !hayDe(q.au, i)) return false;
    const antes = fotoDe(q.x), r = suyas ? repetir(k, q, u) : { x: copia(q.x), au: copiaAu(q.au) }, px = fotoDe(r.x), { au } = r; let faltan = [], tapado = false; for (let j = 0; j < PUNTOS; j++) if (au[j] && (numero[au[j]] === i || escondido(au[j]))) faltan.push(j);
    if (au.ba) { debajoDe(au); const fuera = z => numero[z] === i || (z !== NADIE && escondido(z)); faltan = faltan.filter(j => { const z = au.ba[j]; au.ba[j] = 0; if (!z || fuera(z)) return true; px[j] = au.bp[j]; au[j] = z === NADIE ? 0 : z; return false; }); for (let j = 0; j < PUNTOS; j++) if (au.ba[j] && fuera(au.ba[j])) { au.ba[j] = 0; tapado = true; } } // lo que tapaba, y que no reaparezca si alguien borra encima
    const d = historia(k), fuentes = [[archivo(k), archivoAutores(k)], ...versionesDe(k).map(t => [path.join(d, `${t}.png`), path.join(d, `${t}.bin`)])];
    for (const [f, g] of fuentes) { if (!faltan.length) break; let b; try { b = fs.readFileSync(f); } catch { continue; } const t = f === archivo(k) ? fs.statSync(f).mtimeMs : parseInt(path.basename(f)), x = vacio(); if (b.length) x.drawImage(await loadImage(b), 0, 0); const p = fotoDe(x), a = leerAutores(g), borrado = v => gente[quien[v]]?.bo >= t; faltan = faltan.filter(j => { if (a[j] && (numero[a[j]] === i || escondido(a[j]) || borrado(a[j]))) return true; px[j] = p[j]; au[j] = a[j]; return false; }); }
    for (const j of faltan) px[j] = au[j] = 0;
    const cambia = new Uint8Array(PUNTOS); let algo = false; for (let j = 0; j < PUNTOS; j++) if (antes[j] !== px[j] || q.au[j] !== au[j]) { cambia[j] = 1; algo = true; } if (!algo) { if (tapado) { q.au = au; asentar(k, q); sucios.add(k); } return false; }
    const a0 = antes.slice(), p0 = px.slice(), u0 = q.au.slice(); for (let j = 0; j < PUNTOS; j++) if (!cambia[j]) a0[j] = p0[j] = u0[j] = 0; fs.mkdirSync(lote, { recursive: true }); escribir(path.join(lote, `${k.replaceAll('/', '_')}.bin`), empaquetar(a0, p0, u0, cambia));
    poner(q, px, au); asentar(k, q); n++; marcar(k); return true;
  }
  const poner = (q, px, au) => { const im = q.x.createImageData(CUADRO, CUADRO); new Uint32Array(im.data.buffer).set(px); q.x.putImageData(im, 0, 0); q.au = au; };
  async function mostrarEn(k, f) {
    const b = desempaquetar(fs.readFileSync(f)), P = PUNTOS, a0 = new Uint32Array(b, 0, P), p0 = new Uint32Array(b, P * 4, P), u0 = new Uint16Array(b, P * 8, P), cambia = new Uint8Array(b, P * 10, P), q = await traer(k), px = fotoDe(q.x), au = debajoDe(copiaAu(q.au)); let algo = false;
    for (let j = 0; j < P; j++) if (cambia[j] && !distinto(px[j], p0[j])) { au.bp[j] = px[j]; au.ba[j] = px[j] >>> 24 && au[j] !== u0[j] ? au[j] || NADIE : 0; px[j] = a0[j]; au[j] = u0[j]; algo = true; } // si alguien pintó encima mientras tanto, se queda lo suyo
    if (algo) { poner(q, px, au); asentar(k, q); n++; marcar(k); } return algo;
  }
  // Borrarlo del todo: se oculta y se tira lo guardado para volver a mostrarlo. Antes se hace una copia del lienzo, por si fue un error.
  async function borrarDe(u) {
    if (moderando) return null; await copiar('antes'); const p = gente[u], cuantos = await ocultar(u, true); if (cuantos === null) return null; const lotes = lotesDe(u);
    for (const l of lotes) fs.rmSync(l, { recursive: true, force: true }); delete p.oc; p.bo = ahora(); olvidarRehacer(u); escribir(D('gente.json'), gente); await guardar(); return cuantos + lotes.length;
  }
  // De cuadro en cuadro, para que los demás puedan seguir pintando mientras tanto
  let moderando = false;
  async function ocultar(u, si) {
    if (moderando) return null; moderando = true; const p = gente[u], i = indice(u), dir = carpetaOculta(u); let cuantos = 0;
    try {
      if (si) { const lote = path.join(dir, String(ahora())); p.oc = ahora(); escribir(D('gente.json'), gente); for (const k of [...ver.keys()]) { if (!cuadros.has(k) && !hayDe(leerAutores(archivoAutores(k)), i)) { await new Promise(setImmediate); continue; } if (await enFila(() => ocultarEn(k, u, i, lote))) cuantos++; } }
      else { delete p.oc; escribir(D('gente.json'), gente); for (const l of lotesDe(u)) { for (const f of fs.readdirSync(l).filter(x => x.endsWith('.bin'))) if (await enFila(() => mostrarEn(f.replace('.bin', '').replaceAll('_', '/'), path.join(l, f)))) cuantos++; await guardar(); fs.rmSync(l, { recursive: true, force: true }); } }
    } finally { moderando = false; } return cuantos;
  }
  /* ---- Lo que se puede hacer con una capa ---- */
  const minisDe = k => { let [, x, y] = M.partirClave(k); for (let l = 1; l <= NIVELES; l++) { x >>= 1; y >>= 1; minis.add(`${l}/${x}/${y}`); } };
  const nombreCapa = x => String(x || '').replace(/[\x00-\x1f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  // Cada quien tiene al menos una capa suya: la recibe al entrar
  function darCapa(u) { if (vivas().some(c => c.u === u && !c.priv && !c.car) || vivas().length >= TOPE.capasTotal) return false; capas.l.push({ id: capas.sig++, n: 'Capa 1', u, op: 1, m: 'normal' }); guardarCapas(); return true; }
  async function tocarCapa(u, x) {
    const yo = gente[u], mia = c => c && (c.u === u || (!c.u && yo.duena)), mias = () => vivas().filter(c => c.u === u && !c.car), c = capaDe(x.id), i = capas.l.indexOf(c), minisCapa = q => { for (const z of q.car ? dentroDe(q) : [q]) clavesDe(z.id).forEach(minisDe); };
    const nueva = (n, d, en) => { const q = { id: capas.sig++, n, u, op: 1, m: 'normal', ...d }; capas.l.splice(en, 0, q); return q; }, cabe = (k = 1) => { if (mias().length + k > TOPE.capas) throw new Error(`Puedes tener hasta ${TOPE.capas} capas. Combina o borra alguna.`); if (vivas().length + k > TOPE.capasTotal) throw new Error('El lienzo ya tiene demasiadas capas.'); }, otraCarpeta = () => { if (vivas().filter(q => q.u === u && q.car).length >= TOPE.carpetas) throw new Error(`Puedes tener hasta ${TOPE.carpetas} carpetas.`); }, conElla = q => (q.car ? capas.l.filter(z => z.en === q.id && z.x === q.x) : []); // las que se borraron junto con su carpeta
    if (x.a === 'papelera') return { papelera: capas.l.filter(q => q.x && mia(q) && !(q.en && capas.l.some(f => f.id === q.en && f.x === q.x))).sort((a, b) => b.x - a.x).slice(0, 40).map(q => ({ id: q.id, n: q.n, t: q.x, ...(q.car && { car: conElla(q).length }) })) };
    if (x.a === 'nueva' && x.car) { otraCarpeta(); const s = capaDe(x.sobre), j = s?.en ? capaDe(s.en) : s, hay = new Set(vivas().filter(q => q.u === u && q.car).map(q => q.n)); let k = 1; while (hay.has(k > 1 ? `Carpeta ${k}` : 'Carpeta')) k++; const q = nueva(nombreCapa(x.n) || (k > 1 ? `Carpeta ${k}` : 'Carpeta'), { car: 1 }, j ? capas.l.indexOf(j) + 1 : capas.l.length); guardarCapas(); return { id: q.id }; }
    if (x.a === 'nueva') { cabe(); let s = capaDe(x.sobre); const f = s?.car ? s : capaDe(s?.en), en = f?.u === u ? f : null; if (f && !en) s = f; let k = 1; const hay = new Set(mias().map(q => q.n)); while (hay.has(`Capa ${k}`)) k++; const priv = x.priv && yo.duena; const q = nueva(nombreCapa(x.n) || (priv ? 'Mi capa privada' : `Capa ${k}`), { ...(priv && { priv: 1 }), ...(en && { en: en.id }) }, s ? capas.l.indexOf(s) + 1 : capas.l.length); guardarCapas(); return { id: q.id }; }
    if (x.a === 'recuperar') { const q = capas.l.find(z => z.id === x.id && z.x && mia(z)); if (!q) return {}; const con = conElla(q); if (q.car) otraCarpeta(); if (q.u) cabe(q.car ? con.length : 1); for (const z of [q, ...con]) delete z.x; guardarCapas(); minisCapa(q); return { id: q.id }; }
    if (!mia(c)) throw new Error('Esa capa no es tuya.'); if (ocupadas.has(c.id)) throw new Error('Esa capa se está copiando o combinando. Espera un momento.');
    if (c.car && dentroDe(c).some(q => ocupadas.has(q.id))) throw new Error('Una capa de la carpeta se está copiando o combinando. Espera un momento.');
    if (x.a === 'soltar') { if (!c.car) return {}; const l = dentroDe(c); minisCapa(c); for (const q of capas.l) if (q.en === c.id) delete q.en; capas.l.splice(capas.l.indexOf(c), 1); guardarCapas(); return { id: l.at(-1)?.id }; } // quita la carpeta y deja sus capas
    if (x.a === 'poner') { const f = capaDe(c.en); if (f?.priv && x.priv !== undefined && !x.priv) throw new Error('Está en una carpeta privada. Sácala antes.'); if (c.car) delete x.ab; const todas = c.car ? [c, ...dentroDe(c)] : [c];
      if (x.n !== undefined) { const v = nombreCapa(x.n); if (!v) throw new Error('Escribe un nombre para la capa.'); c.n = v; } if (Number.isFinite(x.op)) c.op = Math.round(M.lim(x.op, 0, 1) * 100) / 100; if (Object.hasOwn(M.MODOS, x.m) && x.m !== 'borrar') c.m = x.m;
      for (const k of ['clip', 'ab', 'priv']) if (x[k] !== undefined && (k !== 'priv' || (yo.duena && c.u === u))) { for (const q of k === 'priv' ? todas : [c]) if (x[k]) { q[k] = 1; if (k === 'priv') delete q.ab; } else delete q[k]; } if (c.priv) delete c.ab; guardarCapas(); if (x.priv !== undefined) { minisCapa(c); if (!c.priv) for (const q of todas) clavesDe(q.id).forEach(k => nuevos.add(k)); } if (x.op !== undefined || x.m || x.clip !== undefined) minisCapa(c); return {};
    }
    if (x.a === 'mover') { // junto a otra: al lado de una que está en una carpeta, o justo debajo de la carpeta, entra en ella (salvo con «fuera»)
      const j = capaDe(x.junto); if (!j || j === c || j.en === c.id) return {}; const f = j.car ? j : capaDe(j.en), entra = f && !c.car && !x.fuera && (j.en || !x.arriba); if (entra && !c.u && f.u === u) throw new Error('Las capas globales no pueden ir en una carpeta.');
      const si = entra && f.u === c.u, z = si ? j : f || j; capas.l.splice(i, 1); if (si) c.en = f.id; else delete c.en; capas.l.splice(capas.l.indexOf(z) + (x.arriba ? 1 : 0), 0, c); guardarCapas(); minisCapa(c); return {};
    }
    if (c.car && (x.a === 'vaciar' || x.a === 'combinar')) throw new Error('Eso se hace con las capas, no con la carpeta.');
    if (x.a === 'borrar' || x.a === 'vaciar') { // va siete días a la papelera
      if (x.a === 'borrar' && !c.u && vivas().filter(q => !q.u).length < 2) throw new Error('Tiene que quedar al menos una capa común.');
      let id; if (x.a === 'vaciar') { const { x: _x, id: _i, ...d } = c; const q = { ...d, id: id = capas.sig++ }; capas.l.splice(i + 1, 0, q); } minisCapa(c); const t = ahora(); for (const q of c.car ? [c, ...dentroDe(c)] : [c]) q.x = t; guardarCapas(); return { id };
    }
    const cuadroACuadro = async (f, de = c) => { for (const k of clavesDe(de.id)) await enFila(async () => { n++; await f(k); aligerar(); }); };
    if (x.a === 'duplicar') {
      const hijas = c.car ? dentroDe(c) : [], copia = (o, d) => ({ ...o, u, id: capas.sig++, ...d }); if (c.car) { otraCarpeta(); if (hijas.length) cabe(hijas.length); } else cabe();
      const q = copia(c, { n: `${c.n.slice(0, 24)} copia` }), nuevas = hijas.map(o => copia(o, { en: q.id })); for (const o of [c, ...hijas]) ocupadas.add(o.id); for (const o of [q, ...nuevas]) if (o.priv) privadas.set(o.id, o.u);
      try { for (const [o, q1] of c.car ? hijas.map((o, k) => [o, nuevas[k]]) : [[c, q]]) await cuadroACuadro(async k => { const a = await traer(k), t = k.replace(/^\d+/, q1.id), b = await traer(t); b.x.drawImage(a.x.canvas, 0, 0); b.au = copiaAu(a.au); asentar(t, b); marcar(t); }, o); } finally { for (const o of [c, ...hijas]) ocupadas.delete(o.id); }
      capas.l.splice(capas.l.indexOf(c) + 1, 0, ...nuevas, q); guardarCapas(); return { id: q.id };
    }
    if (x.a === 'combinar') { // con la siguiente de abajo que también sea suya
      const b = capas.l.slice(0, i).findLast(q => !q.x && q.u === c.u && !q.priv === !c.priv && q.en === c.en); if (!b) throw new Error('Debajo no hay otra capa tuya con la que combinarla.'); if (b.car) throw new Error('Debajo hay una carpeta: no se puede combinar con ella.'); if (ocupadas.has(b.id)) throw new Error('Esa capa se está copiando o combinando. Espera un momento.'); ocupadas.add(c.id).add(b.id); const ks = [];
      try { await cuadroACuadro(async k => {
        const con = id => k.replace(/^\d+/, id), a = await traer(k), t = con(b.id), q = await traer(t), s0 = base.get(c.id), s = s0?.car ? null : s0, p = s && await traer(con(s.id)), antes = fotoDe(q.x), l = [{ ...c, clip: s ? c.clip : 0 }]; // recortada a una carpeta, la de abajo también lo está
        motor.apilar(l, new Map(base), id => (id === c.id ? a.x.canvas : p?.x.canvas), () => 1, (im, f, g) => { q.x.save(); q.x.globalAlpha = f; q.x.globalCompositeOperation = g; q.x.drawImage(im, 0, 0); q.x.restore(); });
        const px = fotoDe(q.x), au = debajoDe(copiaAu(q.au)); for (let j = 0; j < PUNTOS; j++) if (distinto(antes[j], px[j]) && a.au[j]) { if (antes[j] >>> 24) { if (q.au[j] !== a.au[j]) { au.bp[j] = antes[j]; au.ba[j] = q.au[j] || NADIE; } } else { au.bp[j] = a.au.bp?.[j] || 0; au.ba[j] = a.au.ba?.[j] || 0; } au[j] = a.au[j]; } q.au = au; asentar(t, q); marcar(t); ks.push(t);
      }); } finally { ocupadas.delete(c.id); ocupadas.delete(b.id); }
      c.x = ahora(); guardarCapas(); clavesDe(c.id).forEach(minisDe); mandarVersiones('rep', ks); return { id: b.id };
    }
    return {};
  }
  /* ---- Copias completas del lienzo -----
     Una cada madrugada. Los archivos se enlazan, no se duplican: solo ocupa lo que cambie después. */
  const GUARDADAS = { dia: 7, mano: 3, antes: 2 }, NOMBRE_COPIA = /^(\d{4}-\d\d-\d\d)_(\d\d)(\d\d)(\d\d)-(dia|mano|antes)$/;
  const copias = () => fs.readdirSync(COPIAS).map(id => ({ id, m: NOMBRE_COPIA.exec(id) })).filter(c => c.m && fs.existsSync(path.join(COPIAS, c.id, 'capas.json'))).map(({ id, m }) => ({ id, tipo: m[5], dia: m[1], t: leer(path.join(COPIAS, id, 'momento.json'), {}).t || new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`).getTime() })).sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : -1));
  const alDia = async () => { for (let i = 0; i < 4 && (sucios.size || !i); i++) await guardar(); if (sinEspacio) throw new Error('El servidor se quedó sin espacio.'); if (sucios.size) throw new Error('No se pudo guardar el lienzo. Prueba otra vez.'); };
  const copiar = tipo => enFila(async () => { await alDia(); return copiarYa(tipo); });
  function copiarYa(tipo) { // con todo ya en disco y sin esperas, para que nadie pinte a mitad
    const z = enZona(ahora()), id = `${z.dia}_${z.reloj}-${tipo}`, final = path.join(COPIAS, id), tmp = path.join(COPIAS, '.haciendo'); if (fs.existsSync(final)) return id;
    fs.rmSync(tmp, { recursive: true, force: true }); for (const [n, de, fin] of [['cuadros', CUADROS, '.png'], ['autores', AUTORES, '.bin']]) { fs.mkdirSync(path.join(tmp, n), { recursive: true }); for (const a of fs.readdirSync(de)) if (a.endsWith(fin)) fs.linkSync(path.join(de, a), path.join(tmp, n, a)); }
    escribir(path.join(tmp, 'momento.json'), { t: ahora() }); escribir(path.join(tmp, 'zonas.json'), zonas); escribir(path.join(tmp, 'personas.json'), Object.fromEntries(Object.entries(gente).filter(([, p]) => p.i).flatMap(([u, p]) => [p.i, ...(p.tb || [])].map(i => [i, { u, n: p.n || p.w || '' }])))); escribir(path.join(tmp, 'capas.json'), capas); if (duenos) escribir(path.join(tmp, 'duenos.json'), duenos() || {}); fs.renameSync(tmp, final);
    for (const [q, cuantas] of Object.entries(GUARDADAS)) for (const c of copias().filter(z => z.tipo === q).slice(cuantas)) fs.rmSync(path.join(COPIAS, c.id), { recursive: true, force: true }); return id;
  }
  // Vuelve al lienzo de ese día: dibujo y capas. Baneos, nombres y zonas se quedan como están. Antes guarda el de ahora, por si acaso.
  async function recuperarCopia(id) {
    if (moderando) throw new Error('Todavía estoy ocultando o mostrando otros dibujos. Espera un momento.'); if (ocupadas.size) throw new Error('Hay una capa copiándose o combinándose. Espera un momento.'); if (!copias().some(c => c.id === id)) throw new Error('Esa copia ya no está.');
    await enFila(async () => {
      await alDia(); const de = path.join(COPIAS, id), usa = D('.recuperando'); fs.rmSync(usa, { recursive: true, force: true }); fs.cpSync(de, usa, { recursive: true }); // copia de trabajo: la de seguridad podría caducar al guardar la de ahora
      try {
        copiarYa('antes'); const nuevas = JSON.parse(fs.readFileSync(path.join(usa, 'capas.json'), 'utf8')); for (const k of [...ver.keys()]) if (fs.existsSync(archivo(k))) archivar(k);
        for (const [k, q] of [...cuadros]) soltar(k, q); acciones.clear(); pixeles = 0; sucios.clear(); nuevos.clear(); ver.clear(); n++; const t = ahora() / 1000;
        for (const [m, a, fin] of [['cuadros', CUADROS, '.png'], ['autores', AUTORES, '.bin']]) { for (const f of fs.readdirSync(a)) fs.rmSync(path.join(a, f), { force: true }); for (const f of fs.readdirSync(path.join(usa, m))) if (f.endsWith(fin)) { fs.renameSync(path.join(usa, m, f), path.join(a, f)); fs.utimesSync(path.join(a, f), t, t); if (fin === '.png') ver.set(f.replace('.png', '').replaceAll('_', '/'), n); } }
        // Los números de autor de la copia pueden ser de otro servidor: se casan con los de aquí
        const cambio = new Map(); for (const [i, p] of Object.entries(leer(path.join(usa, 'personas.json'), {}))) { if (!/^[0-9a-z]{1,40}$/i.test(p?.u) || !(i > 0 && i < 65536)) continue; p.u = ahoraEs(p.u); const q = gente[p.u] ||= { n: nombreLimpio(p.n), desde: ahora() }; if (!q.i && !quien[i]) { q.i = +i; quien[i] = p.u; } if (indice(p.u) !== +i) cambio.set(+i, q.i); } escribir(D('gente.json'), gente);
        if (cambio.size) for (const k of ver.keys()) { const au = leerAutores(archivoAutores(k)); for (const l of [au, au.ba || []]) for (let j = 0; j < l.length; j++) l[j] = cambio.get(l[j]) ?? l[j]; escribir(archivoAutores(k), empaquetarAu(au)); }
        capas.sig = Math.max(capas.sig, nuevas.sig); capas.l = nuevas.l.map(c => (c.u ? { ...c, u: ahoraEs(c.u) } : c)); guardarCapas(); alRecuperar?.(leer(path.join(usa, 'duenos.json'), {})); hechas.clear(); minis.clear(); for (const f of fs.readdirSync(MINIS)) fs.rmSync(path.join(MINIS, f), { force: true }); huella = ''; guardarEstado(false);
      } finally { fs.rmSync(usa, { recursive: true, force: true }); }
    });
    for (const c of wss.clients) saludar(c);
    for (const u in gente) if (gente[u].oc) await ocultar(u, true); // lo que estaba oculto sigue oculto
  }
  /* ---- Chat: los últimos mensajes, con el nombre y la foto que tenga ahora cada quien ---- */
  let chat = leer(D('chat.json'), []), chatSucio = false; const CHAT = 200, limpiarTexto = x => String(x || '').replace(/[\x00-\x08\x0b-\x1f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069]/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 300);
  /* ---- Stickers: los últimos que cada quien mandó por WhatsApp. Los guarda el bot (lib/lienzo-stickers.js); aquí van las listas ---- */
  const stickers = leer(D('stickers.json'), {}), MAX_ST = 24, HASH = /^[0-9a-f]{32}$/, hayArchivo = (h, x) => fs.existsSync(path.join(STICKERS, `${h}.${x}`)), stickersDe = u => (Object.hasOwn(stickers, u) ? stickers[u] : []);
  const mandarStickers = (u, menos) => { for (const c of wss.clients) if (c.u === u && c !== menos) mandar(c, { t: 'stickers', l: stickersDe(u) }); };
  function nuevoSticker({ u, h, a }) { const de = Object.keys(gente).find(k => k === u || gente[k].fue?.includes(u)); if (!de || gente[de].no || !HASH.test(h) || !hayArchivo(h, 'webp')) return; stickers[de] = [{ h, ...(a && hayArchivo(h, 'mp3') && { a: 1 }) }, ...stickersDe(de).filter(s => s.h !== h)].slice(0, MAX_ST); escribir(D('stickers.json'), stickers); mandarStickers(de); }
  // Se borran los que ya no están en ninguna lista ni en el chat. Los recién llegados se respetan: puede que aún no estén apuntados.
  function limpiarStickers() { let l; try { l = fs.readdirSync(STICKERS); } catch { return; } const usan = new Set([...Object.values(stickers).flat().map(s => s.h), ...chat.map(m => m.st?.h)]); for (const f of l) { const r = path.join(STICKERS, f); try { if (!usan.has(f.split('.')[0]) && Date.now() - fs.statSync(r).mtimeMs > 3600e3) fs.rmSync(r, { force: true }); } catch {} } }
  const verChat = m => ({ ...m, n: nombreDe(m.u), f: gente[m.u]?.f || 0 });
  function quitarChat(f) { const ids = chat.filter(f).map(m => m.id); if (!ids.length) return; chat = chat.filter(m => !ids.includes(m.id)); chatSucio = true; atodos({ t: 'chatfuera', ids }); }

  /* ---- Reinicio por actualización: se avisa, se espera a los trazos a medias, se guarda y entonces ya se puede apagar ---- */
  let apagando = 0, vuelve = null; // 1: avisado · 2: ya no entra nada
  async function prepararReinicio(gracia = 1500) {
    apagando ||= 1; atodos({ t: 'actualizar' }); await new Promise(z => setTimeout(z, gracia)); apagando = 2; await enFila(alDia); guardarEstado(false);
    clearTimeout(vuelve); vuelve = setTimeout(() => { apagando = 0; atodos({ t: 'seguir' }); }, 90e3); vuelve.unref(); // si al final no se reinició, se sigue pintando
  }
  const PAGINA = ['lienzo.html', 'lienzo-motor.js', 'lienzo.js'], version = () => createHash('sha1').update(PAGINA.map(f => fs.readFileSync(path.join(PANEL, f), 'utf8')).join('\n')).digest('hex').slice(0, 12);
  let copiando = false;
  async function copiaDelDia() { const { dia: hoy, hora } = enZona(ahora()); if (copiando || hora < 4 || !ver.size) return; if (copias().some(c => c.tipo === 'dia' && c.dia === hoy)) return; copiando = true; try { await copiar('dia'); } catch (e) { console.error('[LIENZO] copia', e.message); } finally { copiando = false; } }
  // Para mandarla fuera del servidor: todo en un archivo, y una foto del lienzo entero
  async function fotoEntera() { // sin las capas privadas, como las miniaturas
    const lado = 4, c = createCanvas(lado * CUADRO, lado * CUADRO), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); for (let j = 0; j < lado; j++) for (let i = 0; i < lado; i++) { const b = await mini(NIVELES - 2, i, j); if (b.length) x.drawImage(await loadImage(b), i * CUADRO, j * CUADRO); } return c.encode('jpeg', 88);
  }
  // Para !lienzo status, que lo ve todo el grupo: aquí no salen números de teléfono
  let mirando = null;
  const comoVa = () => mirando ||= (async () => { const l = Object.values(gente).filter(p => p.t && !p.no).sort((a, b) => b.t - a.t).slice(0, 6).map(p => ({ n: p.n || '', hace: Math.max(0, ahora() - p.t) })); return { foto: ver.size ? (await fotoEntera()).toString('base64') : null, ultimos: l, dentro: new Set([...wss.clients].map(c => c.u)).size }; })().finally(() => { mirando = null; });
  async function empaquetarCopia() {
    if (!ver.size) return { vacio: 1 }; const id = await copiar('mano'), tar = D('.envio.tar'), foto = D('.envio.jpg'); await new Promise((bien, mal) => execFile('tar', ['-cf', tar, '-C', COPIAS, id], e => (e ? mal(e) : bien())));
    fs.writeFileSync(foto, await fotoEntera()); return { id, tar, foto, peso: fs.statSync(tar).size };
  }

  function vaciarPapelera() {
    const viejas = capas.l.filter(c => c.x && ahora() - c.x > PAPELERA); if (!viejas.length) return;
    for (const c of viejas) for (const k of clavesDe(c.id)) { const q = cuadros.get(k); if (q) soltar(k, q); sucios.delete(k); ver.delete(k); for (const f of [archivo(k), archivoAutores(k), historia(k)]) fs.rmSync(f, { recursive: true, force: true }); }
    capas.l = capas.l.filter(c => !viejas.includes(c)); guardarCapas();
  } vaciarPapelera();

  // De quién es lo que se ve en un sitio: la capa de más arriba, y si se tocó justo al lado de una línea, lo más cercano
  async function autorEn(x, y, radio, capas) {
    let mejor = null; for (const c of capas) {
      for (let j = Math.floor((y - radio) / CUADRO); j <= Math.floor((y + radio) / CUADRO); j++) for (let i = Math.floor((x - radio) / CUADRO); i <= Math.floor((x + radio) / CUADRO); i++) {
        const k = M.clave(c, i, j); if (!ver.has(k)) continue; const { au } = await traer(k), X = x - i * CUADRO, Y = y - j * CUADRO; for (let b = Math.max(0, Math.floor(Y - radio)); b <= Math.min(CUADRO - 1, Y + radio); b++) for (let a = Math.max(0, Math.floor(X - radio)); a <= Math.min(CUADRO - 1, X + radio); a++) { const v = au[b * CUADRO + a]; if (!v) continue; const d = Math.hypot(a + 0.5 - X, b + 0.5 - Y); if (d <= radio + 1 && (!mejor || d < mejor.d - (mejor.c === c ? 0 : 1.5))) mejor = { d, u: quien[v], c }; }
      } if (mejor?.d < 1.5) break;
    } aligerar(); return mejor;
  }

  // Vuelve a dejar una zona como estaba en un momento anterior
  async function restaurar(r, hasta) {
    await guardar(); const x0 = r.x, y0 = r.y, ks = [];
    for (const { id: c } of vivas()) for (let j = Math.floor(y0 / CUADRO); j * CUADRO < y0 + r.h && j < LINEA; j++) for (let i = Math.floor(x0 / CUADRO); i * CUADRO < x0 + r.w && i < LINEA; i++) {
      const k = M.clave(c, i, j); if (!ver.has(k)) continue; if (fs.existsSync(archivo(k)) && fs.statSync(archivo(k)).mtimeMs <= hasta && !sucios.has(k)) continue;
      const d = historia(k), l = versionesDe(k).filter(t => t <= hasta); if (!l.length) continue;
      const b = fs.readFileSync(path.join(d, `${l[0]}.png`)), q = await traer(k), v = vacio(); if (b.length) v.drawImage(await loadImage(b), 0, 0);
      const X = Math.max(0, x0 - i * CUADRO), Y = Math.max(0, y0 - j * CUADRO), W = Math.min(CUADRO, x0 + r.w - i * CUADRO) - X, H = Math.min(CUADRO, y0 + r.h - j * CUADRO) - Y;
      q.x.clearRect(X, Y, W, H); q.x.drawImage(v.canvas, X, Y, W, H, X, Y, W, H); const au = debajoDe(leerAutores(path.join(d, `${l[0]}.bin`))); q.au = debajoDe(copiaAu(q.au)); for (let f = Y; f < Y + H; f++) for (const [a, de] of [[q.au, au], [q.au.bp, au.bp], [q.au.ba, au.ba]]) a.set(de.subarray(f * CUADRO + X, f * CUADRO + X + W), f * CUADRO + X); asentar(k, q); ks.push(k);
    }
    n++; ks.forEach(marcar); return ks;
  }

  async function pngDe(k) { const q = await traer(k); if (!q.png) { const v = ver.get(k), b = await q.x.canvas.encode('png'); if (ver.get(k) === v) q.png = b; return b; } return q.png; }
  // Miniaturas: todas las capas juntas, cada nivel a la mitad del anterior
  const hechas = new Map(); let filaMinis = Promise.resolve();
  const mini = (l, x, y) => { const r = filaMinis.then(() => hacerMini(l, x, y)); filaMinis = r.catch(() => {}); return r; };
  async function hacerMini(l, x, y) {
    const k = `${l}/${x}/${y}`, f = path.join(MINIS, `${k.replaceAll('/', '_')}.png`); if (!minis.has(k)) { if (hechas.has(k)) return hechas.get(k); if (fs.existsSync(f)) { const b = fs.readFileSync(f); hechas.set(k, b); return b; } }
    minis.delete(k); const c = vacio(), m = CUADRO / 2; c.imageSmoothingQuality = 'high'; let algo = false;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      if (l > 1) { const b = await hacerMini(l - 1, x * 2 + i, y * 2 + j); if (b.length) { c.drawImage(await loadImage(b), i * m, j * m, m, m); algo = true; } }
      else {
        const imgs = new Map(), l = publicas(); for (const q of l) { const t = M.clave(q.id, x * 2 + i, y * 2 + j); if (ver.has(t)) imgs.set(q.id, cuadros.get(t)?.x.canvas || await loadImage(await fs.promises.readFile(archivo(t)).catch(() => vacio().canvas.encodeSync('png')))); } if (!imgs.size) continue;
        c.fillStyle = '#fff'; c.fillRect(i * m, j * m, m, m); algo = true; motor.apilar(l, basePublica, q => imgs.get(q), () => 1, (im, a, g) => { c.globalAlpha = a; c.globalCompositeOperation = g; c.drawImage(im, i * m, j * m, m, m); }); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      }
    }
    const b = algo ? await c.canvas.encode('png') : Buffer.alloc(0); hechas.set(k, b); if (hechas.size > 400) hechas.delete(hechas.keys().next().value); fs.writeFile(f, b, () => {}); return b;
  }
  const minisViejas = () => { if (!estado.limpio) for (const k of ver.keys()) { let [, x, y] = M.partirClave(k); for (let l = 1; l <= NIVELES; l++) { x >>= 1; y >>= 1; minis.add(`${l}/${x}/${y}`); } } }; minisViejas();

  /* ---- Personas ---- */
  const claves = new Map(); // enlaces sin usar: resumen -> { u, hasta }
  function invitar({ u, nombre, tel, staff, duena }) {
    const p = gente[u] ||= { desde: ahora() }; p.n ||= nombreLimpio(nombre); p.w = nombreLimpio(nombre) || p.w || ''; if (/^\+\d{7,15}$/.test(tel)) p.tel = tel; p.staff = !!staff; p.duena = !!duena; escribir(D('gente.json'), gente);
    for (const [k, c] of claves) if (c.u === u || c.hasta < ahora()) claves.delete(k); const c = randomBytes(24).toString('hex'); claves.set(resumen(c), { u, hasta: ahora() + 10 * 60e3 }); return { clave: c, no: !!p.no };
  }
  function sesionDe(req) { const g = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(`${GALLETA}=`)), k = g && resumen(g.slice(GALLETA.length + 1)), s = k && Object.hasOwn(sesiones, k) ? sesiones[k] : null; if (!s) return null; if (ahora() - s.t > SESION_MS || !gente[s.u]) { delete sesiones[k]; return null; } if (ahora() - s.t > 24 * HORA) { s.t = ahora(); escribir(D('sesiones.json'), sesiones); } return gente[s.u].no ? null : s.u; }

  /* ---- Lo de una persona pasa a otra: porque eran la misma con dos registros (unir) o porque lo decide la dueña (pasar) ---- */
  function mudar(de, a) {
    const p = gente[de], q = gente[a] ||= { n: p.n, w: p.w, tel: p.tel, desde: p.desde || ahora() }; if (p.i) { indice(a); q.tb = [...(q.tb || []), p.i, ...(p.tb || [])]; } delete p.i; delete p.tb; numerar(); if ((p.t || 0) > (q.t || 0)) { q.t = p.t; q.en = p.en; }
    for (const c of capas.l) if (c.u === de) c.u = a; for (const z of zonas) if (z.u === de) z.u = a; for (const x of acciones.values()) if (x.u === de) { x.u = a; x.fija = true; } escribir(D('gente.json'), gente); guardarCapas(); escribir(D('zonas.json'), zonas); return q;
  }
  const refrescar = (...us) => { for (const c of wss.clients) if (us.includes(c.u)) saludar(c, ''); contarCapas(); contarZonas(); atodos({ t: 'gente', l: presentes() }); }; // sin versión, la página se recarga en cuanto puede
  const pasar = (de, a) => enFila(async () => { mudar(de, a); refrescar(de, a); });
  const unir = (de, a) => enFila(async () => {
    const p = gente[de]; if (!p || de === a) return; const q = mudar(de, a), oc = p.oc || q.oc; q.n ||= p.n; if (p.no) q.no = true; if (oc) q.oc = oc; q.fue = [...(q.fue || []), de, ...(p.fue || [])]; delete gente[de]; fs.rmSync(path.join(FOTOS, `${de}.webp`), { force: true }); if (!q.f) delete q.f;
    for (const s of Object.values(sesiones)) if (s.u === de) s.u = a; for (const c of claves.values()) if (c.u === de) c.u = a; for (const m of chat) if (m.u === de) { m.u = a; chatSucio = true; } if (stickersDe(de).length) { stickers[a] = [...stickersDe(a), ...stickersDe(de).filter(s => !stickersDe(a).some(q => q.h === s.h))].slice(0, MAX_ST); delete stickers[de]; escribir(D('stickers.json'), stickers); } escribir(D('gente.json'), gente); escribir(D('sesiones.json'), sesiones);
    for (const c of wss.clients) if (c.u === de) c.u = a; if (q.no) for (const c of wss.clients) if (c.u === a) c.close(4003, 'fuera'); refrescar(a); return oc;
  }).then(async oc => { while (oc && gente[a]?.oc && await ocultar(a, true) === null) await new Promise(z => setTimeout(z, 1000)); }); // si uno de los dos estaba oculto, lo del otro también

  const enlaceGrupo = () => leer(D('grupo.json'), {}).url || '', ponerGrupo = url => { if (/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/.test(url) && url !== enlaceGrupo()) escribir(D('grupo.json'), { url }); }; // enlace del grupo, para la entrada
  /* ---- Entrar con Discord: los datos de la aplicación los pone la dueña en su panel y no vuelven a salir de aquí ---- */
  const discord = Discord.crear(pedirDiscord), ajustesD = () => leer(D('discord.json'), null), vueltaDe = host => `https://${String(host).replace(/[^\w.:-]/g, '')}/discord/vuelta`, GALLETA_D = `${GALLETA}-dc`; let intentosD = [];
  const galletaD = (v, s) => `${GALLETA_D}=${v}; Path=/; Max-Age=${s}; HttpOnly; Secure; SameSite=Lax`; // Lax: se vuelve desde la página de Discord
  async function entrarDiscord(req, res, q) {
    const c = ajustesD(), ir = (a, ...g) => { res.writeHead(302, { Location: a, 'Cache-Control': 'no-store', 'Set-Cookie': g }); res.end(); }, mal = x => ir(`/#discord=${x}`, galletaD('', 0)); if (!c) return mal('apagado');
    if (!q) { const e = randomBytes(24).toString('hex'); return ir(discord.direccion(c, vueltaDe(req.headers.host), e), galletaD(e, 600)); }
    const e = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith(`${GALLETA_D}=`))?.slice(GALLETA_D.length + 1); if (q.get('error') === 'access_denied') return mal('cancelo'); if (!e || q.get('state') !== e || !q.get('code')) return mal('caduco');
    intentosD = intentosD.filter(t => ahora() - t < 60e3); if (intentosD.length >= 40) return mal('fallo'); intentosD.push(ahora());
    let p; try { p = await discord.quien(c, q.get('code'), vueltaDe(req.headers.host), ahora()); } catch (x) { console.error('[LIENZO] Discord', x.message); return mal('fallo'); } if (p.no) return mal(p.no); const unida = ahoraEs(p.u) !== p.u; p.u = ahoraEs(p.u); // si se juntó con su cuenta de WhatsApp, entra como ella, con su nombre y su foto de siempre
    const g = gente[p.u] ||= { desde: ahora() }; if (g.no) return mal('fuera'); if (!unida) g.w = nombreLimpio(p.nombre) || nombreLimpio(p.usuario) || 'Discord'; g.n ||= g.w || 'Discord'; g.dc = String(p.usuario || '').slice(0, 40); escribir(D('gente.json'), gente);
    if (unida && g.f) { /* ya tiene la suya */ } else if (!p.foto) { if (g.f) ponerFoto(p.u, null); delete g.da; } else if (p.foto !== g.da || !g.f) discord.foto(p.id, p.foto).then(async b => { const x = createCanvas(160, 160).getContext('2d'); x.drawImage(await loadImage(b), 0, 0, 160, 160); const w = await x.canvas.encode('webp', 82); if (gente[p.u]) { gente[p.u].da = p.foto; ponerFoto(p.u, w); } }).catch(x => console.error('[LIENZO] foto de Discord', x.message));
    ir('/', sesionNueva(p.u), galletaD('', 0));
  }
  async function ajustarDiscord(c, x) {
    const hay = ajustesD(), estado = (mas = {}) => { const a = ajustesD(); mandar(c, { t: 'discord', url: vueltaDe(c.host), si: !!a, id: a?.id || '', servidor: a?.servidorN || a?.servidor || '', dias: a?.dias ?? 30, ...mas }); };
    if (x.a === 'quitar') { fs.rmSync(D('discord.json'), { force: true }); return estado({ x: 'Ya no se puede entrar con Discord. Quien ya entró sigue dentro.' }); } if (x.a !== 'poner') return estado();
    const id = String(x.id || '').trim(), secreto = String(x.secreto || '').trim() || (hay?.id === id ? hay.secreto : ''), sv = String(x.servidor || '').trim(), dias = Math.round(M.lim(Number(x.dias) || 0, 0, 3650));
    if (!Discord.ID.test(id)) return estado({ mal: 'El ID de la aplicación son solo números, entre 17 y 20.' }); if (!/^[\w-]{20,80}$/.test(secreto)) return estado({ mal: 'Falta la clave secreta, o está incompleta.' });
    try { const s = !sv ? null : hay?.servidor && sv === (hay.servidorN || hay.servidor) ? { id: hay.servidor, n: hay.servidorN } : await discord.servidorDe(sv); if (sv && !s) return estado({ mal: 'No encontré ese servidor. Pega un enlace de invitación que no haya caducado.' }); if (!await discord.probar({ id, secreto })) return estado({ mal: 'Discord no acepta esas claves. Cópialas otra vez.' });
      escribir(D('discord.json'), { id, secreto, dias, ...(s && { servidor: s.id, servidorN: s.n }) }); fs.chmodSync(D('discord.json'), 0o600); estado({ x: 'Listo: ya se puede entrar con Discord' });
    } catch (e) { console.error('[LIENZO] Discord', e.message); estado({ mal: 'Discord no contesta ahora. Prueba otra vez en un rato.' }); }
  }

  /* ---- Página ---- */
  function sesionNueva(u) { const s = randomBytes(32).toString('hex'), suyas = Object.entries(sesiones).filter(([, x]) => x.u === u).sort((a, b) => a[1].t - b[1].t); for (const [v] of suyas.slice(0, Math.max(0, suyas.length - 4))) delete sesiones[v]; sesiones[resumen(s)] = { u, t: ahora() }; escribir(D('sesiones.json'), sesiones); return `${GALLETA}=${s}; Path=/; Max-Age=${SESION_MS / 1000}; HttpOnly; Secure; SameSite=Strict`; }
  const LETRAS = path.join(__dirname, '..', 'assets', 'fuentes');
  const json = (res, c, x) => { res.writeHead(c, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(x)); };
  async function atender(req, res) {
    const { pathname, searchParams } = new URL(req.url, 'http://x'); let m;
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Robots-Tag', 'noindex');
    if (req.method === 'GET' && pathname === '/') {
      const nonce = randomBytes(16).toString('base64'), lee = f => fs.readFileSync(path.join(PANEL, f), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; connect-src 'self' wss://${String(req.headers.host).replace(/[^\w.:-]/g, '')}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      return res.end(lee('lienzo.html').replace('<html lang="es">', () => `<html lang="es" data-v="${version()}"${ajustesD() ? ' data-dc' : ''}${enlaceGrupo() ? ` data-gr="${enlaceGrupo()}"` : ''}>`).replace('<script>', () => `<script nonce="${nonce}">`).replace('/*LIENZO_JS*/', () => `${lee('lienzo-motor.js')}\n${lee('lienzo.js')}`));
    }
    if (req.method === 'POST' && pathname === '/entrar' && req.headers['x-panel'] === '1') {
      let t = ''; for await (const x of req) { t += x; if (t.length > 500) return json(res, 400, {}); } let c; try { c = JSON.parse(t).clave; } catch {} const k = resumen(c), q = claves.get(k); if (!q || q.hasta < ahora()) return json(res, 401, { error: 'Ese enlace ya se usó o caducó.' });
      claves.delete(k); res.setHeader('Set-Cookie', sesionNueva(q.u)); return json(res, 200, { ok: true });
    }
    if (req.method !== 'GET') return json(res, 404, {});
    if (pathname === '/discord') return entrarDiscord(req, res); if (pathname === '/discord/vuelta') return entrarDiscord(req, res, searchParams);
    if (!sesionDe(req)) return json(res, 401, { error: 'sin sesión' });
    if ((m = /^\/c\/(\d{1,7})\/(\d{1,2})\/(\d{1,2})$/.exec(pathname))) {
      const k = M.clave(+m[1], +m[2], +m[3]); if (!ver.has(k) || !veClave(sesionDe(req), k)) return json(res, 404, {}); const v = ver.get(k), b = await enFila(async () => { const q = ver.get(k); return [q, await pngDe(k)]; }, sesionDe(req));
      res.writeHead(200, { 'Content-Type': 'image/png', 'X-Ver': b[0], 'Cache-Control': +searchParams.get('v') === b[0] && v === b[0] ? 'private, max-age=31536000, immutable' : 'no-store' }); return res.end(b[1]);
    }
    if ((m = /^\/a\/(\d{1,7})\/(\d{1,2})\/(\d{1,2})$/.exec(pathname))) { // lo que quien pregunta no puede borrar en ese cuadro, como una máscara; y debajo, lo que reaparece si borra lo suyo
      const u = sesionDe(req), k = M.clave(+m[1], +m[2], +m[3]); if (!ver.has(k) || !veClave(u, k)) return json(res, 404, {});
      const b = await enFila(async () => { const q = await traer(k), px = q.px || fotoDe(q.x), i = indice(u), { au } = q, d = new Uint32Array(PUNTOS * 2); let hay = 0; for (let j = 0; j < PUNTOS; j++) if (px[j] >>> 24) { if (numero[au[j]] !== i) { d[j] = 0xff000000; hay ||= 1; } else if (au.ba?.[j]) { d[PUNTOS + j] = au.bp[j]; hay = 2; } } aligerar(); if (!hay) return null; const x = createCanvas(CUADRO, CUADRO * hay).getContext('2d'); x.putImageData(new ImageData(new Uint8ClampedArray(d.buffer, 0, PUNTOS * 4 * hay), CUADRO, CUADRO * hay), 0, 0); return x.canvas.encode('png'); });
      res.writeHead(b ? 200 : 204, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }); return res.end(b || undefined);
    }
    if ((m = /^\/m\/(\d)\/(\d{1,2})\/(\d{1,2})$/.exec(pathname)) && +m[1] >= 1 && +m[1] <= NIVELES && +m[2] < LINEA >> +m[1] && +m[3] < LINEA >> +m[1]) {
      const b = await mini(+m[1], +m[2], +m[3]), e = `"${createHash('sha1').update(b).digest('hex').slice(0, 16)}"`; res.setHeader('ETag', e); res.setHeader('Cache-Control', 'private, no-cache'); if (req.headers['if-none-match'] === e) { res.writeHead(304); return res.end(); }
      res.writeHead(b.length ? 200 : 204, { 'Content-Type': 'image/png' }); return res.end(b);
    }
    if ((m = /^\/p\/([0-9a-z]{1,40})$/i.exec(pathname)) && Object.hasOwn(gente, m[1]) && gente[m[1]].f && fs.existsSync(path.join(FOTOS, `${m[1]}.webp`))) { res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400' }); return res.end(fs.readFileSync(path.join(FOTOS, `${m[1]}.webp`))); }
    if ((m = /^\/s\/([0-9a-f]{32})\.(webp|mp3)$/.exec(pathname)) && (stickersDe(sesionDe(req)).some(s => s.h === m[1]) || chat.some(q => q.st?.h === m[1])) && hayArchivo(m[1], m[2])) { res.writeHead(200, { 'Content-Type': m[2] === 'mp3' ? 'audio/mpeg' : 'image/webp', 'Cache-Control': 'private, max-age=2592000, immutable' }); return res.end(await fs.promises.readFile(path.join(STICKERS, `${m[1]}.${m[2]}`))); }
    if ((m = /^\/f\/([A-Za-z0-9]+)\.ttf$/.exec(pathname)) && fs.existsSync(path.join(LETRAS, `${m[1]}.ttf`))) { res.writeHead(200, { 'Content-Type': 'font/ttf', 'Cache-Control': 'private, max-age=2592000' }); return res.end(fs.readFileSync(path.join(LETRAS, `${m[1]}.ttf`))); }
    json(res, 404, {});
  }
  const servidor = http.createServer((req, res) => { atender(req, res).catch(e => { console.error('[LIENZO]', e.message); if (!res.headersSent) json(res, 500, {}); else res.destroy(); }); });

  /* ---- En vivo ---- */
  const wss = new WebSocketServer({ noServer: true, maxPayload: TOPE.mensaje, perMessageDeflate: false });
  servidor.on('upgrade', (req, s, cab) => {
    const no = c => { s.end(`HTTP/1.1 ${c} X\r\nConnection: close\r\n\r\n`); }, u = sesionDe(req); let origen = ''; try { origen = new URL(req.headers.origin).host; } catch {}
    const [ruta, v] = req.url.split('?v='); if (ruta !== '/vivo' || origen !== req.headers.host) return no(403); if (!u) return no(401); const mias = [...wss.clients].filter(c => c.u === u); if (mias.length >= TOPE.pestanas) mias[0].close(4001, 'otra'); if (wss.clients.size >= TOPE.conectados) return no(503);
    wss.handleUpgrade(req, s, cab, c => { c.u = u; c.host = req.headers.host; c.id = randomBytes(5).toString('hex'); c.vieja = !v; entrar(c); });
  });
  const mandar = (c, x) => { if (c.readyState === 1 && c.bufferedAmount < 20e6) c.send(typeof x === 'string' ? x : JSON.stringify(x)); };
  const atodos = (x, menos) => { const t = JSON.stringify(x); for (const c of wss.clients) if (c !== menos) mandar(c, t); };
  const presentes = () => { const r = {}; for (const c of wss.clients) r[c.id] = { u: c.u, n: nombreDe(c.u), f: gente[c.u]?.f || 0, v: c.vista && [Math.round(c.vista[0] + c.vista[2] / 2), Math.round(c.vista[1] + c.vista[3] / 2)] }; return r; };
  // Todas las personas que han entrado, solo para la dueña: aquí sí va el número, para saber quién es de verdad
  const personas = () => { const en = new Set([...wss.clients].map(c => c.u)); return Object.entries(gente).map(([u, p]) => ({ u, n: nombreDe(u), w: p.w && p.w !== p.n ? p.w : '', tel: p.tel || '', ...(p.dc && { dc: p.dc }), f: p.f || 0, si: en.has(u), no: !!p.no, oc: p.oc || 0, t: p.t || 0, en: p.en, jefa: !!p.duena })).sort((a, b) => b.si - a.si || b.t - a.t); };
  const zonasDe = u => zonas.map(z => ({ ...z, n: nombreDe(z.u), mia: z.u === u }));
  const mandarVersiones = (t, ks) => { if (!ks.some(k => privadas.has(parseInt(k)))) return atodos({ t, k: versiones(ks) }); for (const c of wss.clients) { const l = ks.filter(k => veClave(c.u, k)); if (l.length) mandar(c, { t, k: versiones(l) }); } };
  const listaCapas = u => vivas().filter(c => laVe(u, c.id)).map(c => ({ ...c, d: c.u ? nombreDe(c.u) : '' }));
  const contarCapas = (c, id) => { for (const z of wss.clients) if (z !== c) mandar(z, { t: 'capas', l: listaCapas(z.u) }); if (c) mandar(c, { t: 'capas', l: listaCapas(c.u), id }); }; // id: la capa en la que se queda quien lo pidió
  const contarZonas = () => { for (const c of wss.clients) mandar(c, { t: 'zonas', l: zonasDe(c.u) }); };
  const ve = (c, ks, v = c.vista) => { return v && ks.some(k => { const [, x, y] = M.partirClave(k); return x * CUADRO < v[0] + v[2] && (x + 1) * CUADRO > v[0] && y * CUADRO < v[1] + v[3] && (y + 1) * CUADRO > v[1]; }); };
  const versiones = ks => Object.fromEntries(ks.map(k => [k, ver.get(k)]));
  const saludar = (c, v = version()) => { if (darCapa(c.u)) for (const z of wss.clients) if (z !== c) mandar(z, { t: 'capas', l: listaCapas(z.u) }); mandar(c, { t: 'hola', v, id: c.id, u: c.u, n: nombreDe(c.u), sin: gente[c.u].n ? 0 : 1, f: gente[c.u].f || 0, staff: !!gente[c.u].staff, duena: !!gente[c.u].duena, capas: listaCapas(c.u), chat: chat.slice(-80).map(verChat), ver: Object.fromEntries([...ver].filter(([k]) => veClave(c.u, k))), zonas: zonasDe(c.u), gente: presentes(), pausa, max: { zona: TOPE.zona, zonas: TOPE.zonas, capas: TOPE.capas } }); };
  function entrar(c) {
    c.cubo = { puntos: 6000, acciones: 40, imagenes: 30, chat: 5, vivos: 60, t: ahora() }; c.on('error', () => {}); c.on('pong', () => { c.muerto = false; });
    mirarQuien(); saludar(c); atodos({ t: 'gente', l: presentes() }, c); alEntrar?.(c.u);
    c.on('close', () => { dejarForma(c).catch(() => {}); mirarQuien(); atodos({ t: 'gente', l: presentes() }); atodos({ t: 'vivo', de: c.id, fin: 1 }); });
    c.on('message', (d, binario) => { c.toco = Date.now(); recibir(c, d, binario).catch(e => { console.error('[LIENZO]', e.message); mandar(c, { t: 'aviso', x: 'Algo falló. Prueba otra vez.' }); }); });
  }
  // Cada quien puede gastar tanto por segundo; se va rellenando
  const RITMO = { puntos: 1500, acciones: 8, imagenes: 2, chat: 0.6, vivos: 25 }, LLENO = { puntos: 9000, acciones: 50, imagenes: 30, chat: 6, vivos: 80 };
  function gastar(c, que, cuanto = 1) { const q = c.cubo, t = ahora(), s = (t - q.t) / 1000; q.t = t; for (const k in RITMO) q[k] = Math.min(LLENO[k], q[k] + s * RITMO[k]); if (q[que] < cuanto) return false; q[que] -= cuanto; return true; }

  const deLejos = t => { const m = JSON.parse(t), n = m.pts.length / 3, cada = Math.ceil(n / 8), l = []; for (let i = 0; i < n; i++) if (i === n - 1 || i % cada === 0) l.push(...m.pts.slice(i * 3, i * 3 + 3)); return JSON.stringify({ ...m, pts: l }); };
  async function recibir(c, d, binario) {
    let x, resto = null; if (binario) { const l = d.length > 4 ? d.readUInt32LE(0) : 0; if (!l || l > 1e6 || l > d.length - 4) return; x = JSON.parse(d.toString('utf8', 4, 4 + l)); resto = d.subarray(4 + l); } else { if (d.length > 400e3) return; x = JSON.parse(d.toString()); }
    if (!x || typeof x !== 'object') return; const u = c.u, yo = gente[u]; if (yo.no) return c.close(4003, 'fuera');
    const no = m => mandar(c, { t: 'no', r: x.r, x: m });
    if (x.t === 'vista') { if (Array.isArray(x.v) && x.v.length === 4 && x.v.every(Number.isFinite)) { c.vista = x.lejos ? [0, 0, 0, 0] : x.v; c.lejos = x.lejos ? x.v : null; } return; } // de lejos no hacen falta los trazos enteros: basta un resumen de lo que se está pintando
    if (x.t === 'vivo') { // lo que se está pintando ahora mismo: solo se reenvía a quien mira por ahí
      if (!Array.isArray(x.pts) || x.pts.length > 900 || !x.pts.every(Number.isFinite) || !gastar(c, 'vivos')) return; const o = x.o && M.limpiar({ ...x.o, h: 'trazo', pts: x.pts.length ? x.pts.slice(0, 3) : [0, 0, 1] }); if (x.o && !o) return; if (o) delete o.pts;
      const [a, b] = x.pts, k = [M.clave(0, Math.floor(a / CUADRO), Math.floor(b / CUADRO))], t = JSON.stringify({ t: 'vivo', de: c.id, n: nombreDe(u), o, pts: x.pts, i: x.i ? 1 : 0, fin: x.fin ? 1 : 0 }); const capa = c.capaViva = x.o ? x.o.c : c.capaViva; if (o) c.calla = o.m === 'borrar' && !(o.tot && yo.duena); if (c.calla) return; /* al borrar no se sabe aún qué es suyo: se enseña al terminar */ let resumen = null; for (const z of wss.clients) if (z !== c && laVe(z.u, capa)) { if (x.fin || ve(z, k)) mandar(z, t); else if (z.lejos && ve(z, k, z.lejos)) mandar(z, resumen ||= deLejos(t)); } return;
    }
    if (x.t === 'op') {
      if (apagando > 1) return no('El lienzo se está actualizando. Espera unos segundos.'); if (sinEspacio) return no('El servidor se quedó sin espacio. Avisa a la dueña.'); if (pausa && !yo.staff) return no('El lienzo está en pausa.'); const o = M.limpiar(x.o); if (!o) return no('Ese trazo no se pudo guardar.'); if (!yo.duena) delete o.tot; if (!puedePintar(u, o.c)) return no(capaDe(o.c)?.car ? 'Eso es una carpeta. Elige una capa para pintar.' : 'En esa capa no puedes pintar.');
      if (!gastar(c, 'acciones') || (o.h === 'trazo' && !gastar(c, 'puntos', o.pts.length / 3)) || (o.h === 'img' && !gastar(c, 'imagenes')) || (espera > 300 && !yo.duena)) return no('Vas muy rápido. Espera un momento.');
      let imgs = null, bufs = null; if (o.h === 'img') {
        const ls = x.o.partes.map(p => p.l); if (!resto || !ls.every(l => Number.isInteger(l) && l > 0) || ls.reduce((a, b) => a + b, 0) !== resto.length || resto.length > TOPE.imagen) return no('Esa imagen no se pudo leer.');
        let en = 0; bufs = ls.map(l => resto.subarray(en, en += l)); for (const [i, b] of bufs.entries()) { const t = tipoImagen(b), p = o.partes[i]; if (!t || medidasDe(b, t).some((v, j) => v !== [p.w, p.h][j])) return no('Esa imagen no se pudo leer.'); } imgs = await Promise.all(bufs.map(b => loadImage(Buffer.from(b)))).catch(() => null); if (!imgs) return no('Esa imagen no se pudo leer.');
      }
      const h = await enFila(() => { olvidarRehacer(u); return hacer(u, o, imgs); }, u); if (!h) return no(''); c.edita = 0; const { ks } = h, cab = { t: 'op', de: c.id, o, ...h }; mandar(c, { t: 'si', r: x.r, ...h });
      let t; if (o.h === 'trazo') t = JSON.stringify(cab); else { const j = Buffer.from(JSON.stringify({ ...cab, o: { ...o, partes: o.partes.map((p, i) => ({ ...p, l: bufs[i].length })) } })), l = Buffer.alloc(4); l.writeUInt32LE(j.length); t = Buffer.concat([l, j, resto]); }
      for (const z of wss.clients) if (z !== c && z.readyState === 1 && laVe(z.u, o.c) && ve(z, ks) && z.bufferedAmount < 20e6) z.send(t); return;
    }
    // Editar una forma: se quita mientras se ajusta. Si quien la edita se va sin terminar, vuelve sola (al cerrarse la conexión).
    if ((x.t === 'des' || x.t === 'reh') && x.id !== undefined) {
      const quita = x.t === 'des', ks = Number.isInteger(x.id) && gastar(c, 'acciones') ? await enFila(() => { const a = acciones.get(x.id), l = quita && a?.u === u && a.no ? [] : deshacer(u, !quita, x.id); if (l) { for (const o of wss.clients) if (o.u === u && o.edita === x.id) o.edita = 0; c.edita = quita ? x.id : 0; } return l; }, u) : null;
      if (ks?.length) mandarVersiones('rep', ks); mandar(c, { t: 'forma', r: x.r, ok: ks ? 1 : 0 }); if (c.readyState !== 1) await dejarForma(c); return;
    }
    if (x.t === 'des' || x.t === 'reh') { if (!gastar(c, 'acciones')) return; const ks = await enFila(() => deshacer(u, x.t === 'reh'), u); if (!ks) return mandar(c, { t: 'aviso', x: x.t === 'des' ? 'No hay nada más que deshacer' : 'No hay nada que rehacer' }); return mandarVersiones('rep', ks); }
    if (x.t === 'nombre') { const v = nombreLimpio(x.n); if (!v) return no('Ese nombre no se puede usar. Prueba con letras y sin números largos.'); if (!gastar(c, 'imagenes')) return; yo.n = v; escribir(D('gente.json'), gente); atodos({ t: 'gente', l: presentes() }); contarCapas(); return contarZonas(); }
    if (x.t === 'stickers') return mandar(c, { t: 'stickers', l: stickersDe(u) });
    if (x.t === 'chat') {
      const v = limpiarTexto(x.x), en = Array.isArray(x.en) && x.en.length === 2 && x.en.every(q => Number.isFinite(q) && q >= 0 && q <= LADO) ? x.en.map(Math.round) : null, st = x.st === undefined ? null : stickersDe(u).find(s => s.h === x.st && hayArchivo(s.h, 'webp')); if (x.st !== undefined && !st) return no('Ese sticker ya no está. Vuelve a abrir la lista.'); if (!v && !en && !st) return; if (!gastar(c, 'chat')) return mandar(c, { t: 'aviso', x: 'Escribes muy rápido. Espera un momento.' });
      const m = { id: randomBytes(6).toString('hex'), u, x: v, t: ahora(), ...(en && { en }), ...(st && { st }) }; chat.push(m); if (chat.length > CHAT) chat = chat.slice(-CHAT); chatSucio = true; return atodos({ t: 'chat', m: verChat(m) });
    }
    if (x.t === 'chatfuera') return quitarChat(m => m.id === x.id && (m.u === u || yo.staff || yo.duena));
    if (x.t === 'capa') { if (!gastar(c, 'acciones', x.a === 'duplicar' || x.a === 'combinar' ? 5 : 1)) return no('Vas muy rápido. Espera un momento.'); let q; try { q = await tocarCapa(u, x); } catch (e) { return no(e.message); } if (q.papelera) return mandar(c, { t: 'papelera', l: q.papelera }); return contarCapas(c, q.id); }
    if (x.t === 'zona') {
      const z = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, Math.round(Number(x[k]))])); if (!Object.values(z).every(Number.isFinite) || z.x < 0 || z.y < 0 || z.x + z.w > LADO || z.y + z.h > LADO || z.w < 64 || z.h < 64) return no('Esa zona no cabe en el lienzo.');
      if (z.w > TOPE.zona || z.h > TOPE.zona) return no(`Una zona puede medir hasta ${TOPE.zona} × ${TOPE.zona}.`); if (!yo.staff && zonas.filter(q => q.u === u).length >= TOPE.zonas) return no(`Puedes reservar hasta ${TOPE.zonas} zonas. Libera una para reservar otra.`); if (zonas.some(q => q.x < z.x + z.w && q.x + q.w > z.x && q.y < z.y + z.h && q.y + q.h > z.y)) return no('Se cruza con una zona que ya está reservada.');
      zonas.push({ id: randomBytes(5).toString('hex'), u, ...z, abierta: false, t: ahora() }); escribir(D('zonas.json'), zonas); return contarZonas();
    }
    if (x.t === 'zonafuera' || x.t === 'zonaabre') { const i = zonas.findIndex(q => q.id === x.id && (q.u === u || yo.staff)); if (i < 0) return; if (x.t === 'zonafuera') zonas.splice(i, 1); else zonas[i].abierta = !zonas[i].abierta; escribir(D('zonas.json'), zonas); return contarZonas(); }
    if (x.t === 'autor') { // quién hizo este trazo: lo puede preguntar cualquiera
      const l = Array.isArray(x.c) ? x.c.slice(0, TOPE.capasTotal) : [], pedidas = new Set(l); if (![x.x, x.y].every(q => Number.isFinite(q) && q >= 0 && q < LADO) || !gastar(c, 'vivos')) return;
      const a = await enFila(() => autorEn(x.x, x.y, M.lim(Number(x.radio) || 2, 1, 40), vivas().filter(q => pedidas.has(q.id) && laVe(u, q.id)).map(q => q.id).reverse())), p = a && gente[a.u]; return mandar(c, { t: 'autor', r: x.r, a: p ? { u: a.u, n: nombreDe(a.u), f: p.f || 0, c: a.c, yo: a.u === u } : null });
    }
    if (yo.duena && x.t === 'discord') return gastar(c, 'acciones', 4) ? ajustarDiscord(c, x) : no('Vas muy rápido. Espera un momento.');
    if (yo.duena && x.t === 'personas') return mandar(c, { t: 'personas', l: personas() });
    if (yo.duena && x.t === 'copias') return mandar(c, { t: 'copias', l: copias() });
    if (yo.duena && ['copiar', 'recuperarcopia', 'enviarcopia'].includes(x.t)) {
      if (!gastar(c, 'acciones', 5) || copiando) return no('Todavía estoy con otra copia. Espera un momento.'); copiando = true;
      try { let m = ''; if (x.t === 'copiar') { await copiar('mano'); m = 'Copia guardada'; } else if (x.t === 'recuperarcopia') { await recuperarCopia(String(x.id)); m = 'Listo: el lienzo está como en esa copia. El de antes quedó guardado por si te arrepientes.'; } else m = await alPedirEnvio?.() || 'Ahora no se puede mandar'; mandar(c, { t: 'aviso', x: m }); } catch (e) { console.error('[LIENZO] copia', e.message); no(e.message); } finally { copiando = false; }
      return mandar(c, { t: 'copias', l: copias() });
    }
    if (yo.duena && x.t === 'ocultar') {
      if (!Object.hasOwn(gente, x.u) || x.u === u) return; const r = await ocultar(x.u, !!x.si); mandar(c, { t: 'aviso', x: r === null ? 'Todavía estoy ocultando o mostrando otros dibujos. Espera un momento.' : !r ? `No había nada que ${x.si ? 'ocultar' : 'mostrar'} de ${nombreDe(x.u)}` : x.si ? `Oculté los dibujos de ${nombreDe(x.u)}` : `Los dibujos de ${nombreDe(x.u)} se ven otra vez` }); return mandar(c, { t: 'personas', l: personas() });
    }
    if (yo.duena && x.t === 'borrarde') {
      const p = Object.hasOwn(gente, x.u) ? gente[x.u] : null; if (!p || p.duena || x.u === u) return no('Elige a otra persona.'); if (copiando) return no('Todavía estoy con una copia. Espera un momento.'); const r = await borrarDe(x.u).catch(e => { console.error('[LIENZO] borrar', e.message); return -1; });
      mandar(c, { t: 'aviso', x: r === null ? 'Todavía estoy ocultando o mostrando otros dibujos. Espera un momento.' : r < 0 ? 'No se pudo borrar. Prueba otra vez.' : r ? `Borré los dibujos de ${nombreDe(x.u)}` : `No había nada que borrar de ${nombreDe(x.u)}` }); return mandar(c, { t: 'personas', l: personas() });
    }
    if (yo.duena && x.t === 'pasar') {
      const [p, q] = [x.u, x.a].map(z => (Object.hasOwn(gente, z) ? gente[z] : null)); if (!p || !q || p === q || p.duena) return no('Elige a otra persona.'); if (p.oc || q.oc || moderando) return no('Primero muestra sus dibujos: ahora hay algo oculto.'); if (ocupadas.size) return no('Hay una capa copiándose o combinándose. Espera un momento.');
      await pasar(x.u, x.a); mandar(c, { t: 'aviso', x: `Lo de ${nombreDe(x.u)} ahora es de ${nombreDe(x.a)}` }); return mandar(c, { t: 'personas', l: personas() });
    }
    if (!yo.staff && !yo.duena) return; // lo de abajo es solo para la dueña y los owners
    if (x.t === 'quien') return mandar(c, { t: 'quien', l: quienes(x.x, x.y) });
    if (x.t === 'limpiar') { const ks = await enFila(() => deshacerTodo(x.u)); mandarVersiones('rep', ks); return mandar(c, { t: 'aviso', x: ks.length ? 'Quité lo último que pintó' : 'No queda nada reciente que quitar. Usa «Volver atrás».' }); }
    if (x.t === 'vetar') { const p = Object.hasOwn(gente, x.u) ? gente[x.u] : null; if (!p || x.u === u || p.duena || (p.staff && !yo.duena)) return no('A esa persona no se la puede vetar.'); p.no = !!x.si; if (!p.no) delete p.no; escribir(D('gente.json'), gente); if (p.no) quitarChat(m => m.u === x.u); if (p.no) for (const z of wss.clients) if (z.u === x.u) z.close(4003, 'fuera'); return mandar(c, { t: 'aviso', x: p.no ? `${nombreDe(x.u)} ya no puede entrar` : `${nombreDe(x.u)} puede volver a entrar` }), yo.duena && mandar(c, { t: 'personas', l: personas() }); }
    if (x.t === 'atras') { const r = Object.fromEntries(['x', 'y', 'w', 'h'].map(k => [k, Math.round(Number(x[k]))])), h = Number(x.horas); if (!Object.values(r).every(Number.isFinite) || r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1 || r.w > 4096 || r.h > 4096 || !(h > 0 && h < 24 * 400)) return; const ks = await enFila(() => restaurar(r, ahora() - h * HORA)); mandarVersiones('rep', ks); return mandar(c, { t: 'aviso', x: ks.length ? 'Zona devuelta a como estaba' : 'Esa zona no ha cambiado desde entonces' }); }
    if (x.t === 'pausa') { pausa = !!x.si; guardarEstado(false); return atodos({ t: 'pausa', si: pausa }); }
  }
  const reloj = setInterval(guardar, guardarCada), rapido = setInterval(() => { if (nuevos.size) { const k = [...nuevos]; nuevos.clear(); mandarVersiones('ver', k); } }, 1500);
  // Páginas abiertas de antes de que supieran recargarse solas: se les avisa y se recargan en cuanto quien pinta para un momento.
  // Su entrada vive en la galleta, así que vuelven al mismo sitio sin otro enlace. Aprovecha que su cuadro «Quién pintó por aquí» admite etiquetas.
  const recargas = new Map(), RECARGA = { t: 'quien', l: [{ u: '"><meta http-equiv="refresh" content="0;url=/"><i x="', n: 'Actualizando el lienzo…', t: 0 }] };
  const viejas = setInterval(() => {
    const t = Date.now(); for (const c of wss.clients) {
      if (!c.vieja || c.readyState !== 1) continue; c.desde ||= t; if (!c.avisada) { c.avisada = true; mandar(c, { t: 'aviso', x: '🔄 El lienzo se actualizó. Esta página se va a recargar sola: no necesitas otro enlace.' }); continue; }
      if (t - Math.max(c.desde, c.toco || 0) < (t - c.desde > 120e3 ? 2500 : 8000)) continue; c.vieja = false; const n = (recargas.get(c.u) || 0) + 1; recargas.set(c.u, n); if (n <= 6) mandar(c, { ...RECARGA, l: [{ ...RECARGA.l[0], t }] });
    }
  }, 1000); servidor.on('close', () => clearInterval(viejas));
  let vueltas = 0; const latido = setInterval(() => { mirarQuien(); vaciarPapelera(); if (++vueltas % 20 === 1) limpiarStickers(); copiaDelDia();
    for (const c of wss.clients) { if (c.muerto) { c.terminate(); continue; } c.muerto = true; c.ping(); } }, 30e3); servidor.on('close', () => clearInterval(latido));
  const repasarRoles = ({ staff, duena }) => { for (const u in gente) { gente[u].staff = staff.includes(u); gente[u].duena = duena.includes(u); } escribir(D('gente.json'), gente); };
  // Foto de perfil que consiguió el bot (null: no tiene o no la deja ver)
  function ponerFoto(u, b) { const p = gente[u]; if (!p) return; const f = path.join(FOTOS, `${u}.webp`); if (b) { escribir(f, b); p.f = ahora(); } else { fs.rmSync(f, { force: true }); delete p.f; } escribir(D('gente.json'), gente); atodos({ t: 'gente', l: presentes() }); }
  return { servidor, ponerGrupo, invitar, repasarRoles, ponerFoto, copias, copiaDelDia, empaquetarCopia, comoVa, prepararReinicio, nuevoSticker, limpiarStickers, unir, cerrar, guardar, wss, ver, gente };
}

if (require.main === module) {
  const [, , carpeta, socket] = process.argv;
  // De normal cede el paso al bot; con alguien dentro va por delante. En Linux la prioridad es de cada hilo, y así entran los que comprimen los cuadros.
  const prioridad = p => { let hilos = ['0']; try { hilos = fs.readdirSync('/proc/self/task'); } catch {} for (const h of hilos) try { os.setPriority(+h, p); } catch {} }; prioridad(5);
  fs.mkdirSync(carpeta, { recursive: true });
  let pidiendo = null; const alPedirEnvio = () => new Promise(bien => { pidiendo = bien; setTimeout(bien, 5 * 60e3, 'WhatsApp tarda demasiado. Mira tu privado en un rato.'); process.send?.({ enviar: 1 }); });
  const L = crear(carpeta, { alEntrar: u => process.send?.({ entro: u }), alPedirEnvio, duenos: () => leer(path.join(carpeta, '..', 'lienzoPersonas.json'), null), alRecuperar: d => process.send?.({ duenos: d }), alUsar: v => prioridad(v ? -5 : 5) }); fs.rmSync(socket, { force: true });
  process.umask(0o077); L.servidor.listen(socket, () => process.send?.({ listo: 1 }));
  let ido = false; const irse = () => { if (ido) return; ido = true; L.cerrar(); process.exit(0); };
  process.on('message', x => { if (x.invitar) process.send({ r: x.r, ...L.invitar(x.invitar) }); if (x.empaquetar) L.empaquetarCopia().then(q => process.send({ r: x.r, ...q }), e => process.send({ r: x.r, error: e.message })); if (x.comoVa) L.comoVa().then(q => process.send({ r: x.r, ...q }), e => process.send({ r: x.r, error: e.message })); if (x.reiniciar) L.prepararReinicio().then(() => process.send({ r: x.r }), e => process.send({ r: x.r, error: e.message })); if (x.enviado) pidiendo?.(x.enviado); for (const [de, a] of x.unir || []) L.unir(de, a).catch(e => console.error('[LIENZO] unir', e.message)); if (x.grupo) L.ponerGrupo(x.grupo); if (x.roles) L.repasarRoles(x.roles); if (x.sticker) L.nuevoSticker(x.sticker); if (x.foto) L.ponerFoto(x.foto, x.b ? Buffer.from(x.b, 'base64') : null); });
  process.on('SIGUSR2', () => { L.prepararReinicio().then(() => console.log('[LIENZO] guardado, listo para reiniciar'), e => console.error('[LIENZO]', e.message)); });
  for (const s of ['SIGTERM', 'SIGINT', 'disconnect']) process.on(s, irse);
}
module.exports = { crear };
