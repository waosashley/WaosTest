const fs = require('fs');
const path = require('path');
const U = require('./utils');
const { formatoTiempo } = require('./economy');

// Gacha por grupo: { [groupJid]: { personajes: { [id]: personaje }, cooldowns: { [num]: { rw, c, voto } } } }
// personaje: { id, nombre, fuente, valor, genero, duenoJid, creado }
const ARCHIVO = 'gacha.json';
const IMAGENES_DIR = path.join(__dirname, '..', 'data', 'gacha');
if (!fs.existsSync(IMAGENES_DIR)) fs.mkdirSync(IMAGENES_DIR, { recursive: true });
const datos = U.loadJSON(ARCHIVO, {});

const MIN = 60 * 1000;
const COOLDOWNS = { rw: 5 * MIN, rg: 5 * MIN, c: 5 * MIN, cg: 5 * MIN, voto: 3 * 60 * MIN };
const PROTEGIDO_MS = 20 * 1000;
const EXPIRA_MS = 60 * 1000;
const VOTO_MIN = 35;
const VOTO_MAX = 50;
const CLAVE_MODO_TEST = 'modoTest';
const CLAVE_GLOBAL = 'gachaGlobal';
const CLAVE_CATALOGO = 'catalogoPersonalizados';
const CLAVE_DIARIO = 'diarioTest';
const CLAVE_COOLDOWN_VOTO = 'cooldownsVoto';
const CLAVE_RESPALDOS = 'respaldosGacha';

// Rolls de !rw activos: msgId del mensaje del bot → { groupJid, personajeId, autor, creado }. Viven en memoria.
const rolls = new Map();

const guardar = () => U.saveJSON(ARCHIVO, datos);

function grupo(groupJid) {
  if (!datos[groupJid]) datos[groupJid] = { personajes: {}, cooldowns: {} };
  return datos[groupJid];
}

// Catálogo global de personajes personalizados (!gacha add). Dueño y valor se guardan por grupo en grupo.estado.
function catalogo() {
  if (!datos[CLAVE_CATALOGO]) datos[CLAVE_CATALOGO] = {};
  return datos[CLAVE_CATALOGO];
}

function estadoPersonalizado(groupJid, id) {
  const g = grupo(groupJid);
  if (!g.estado) g.estado = {};
  if (!g.estado[id]) g.estado[id] = { valor: catalogo()[id].valor, duenoJid: null };
  return g.estado[id];
}

// Une la definición global con el estado del grupo. Los externos (AniList, RAWG) viven completos en el grupo.
function completo(groupJid, id) {
  const def = catalogo()[id];
  if (!def) return grupo(groupJid).personajes[id] || null;
  return { ...def, ...estadoPersonalizado(groupJid, id) };
}

function listar(groupJid) {
  const ids = new Set([...Object.keys(grupo(groupJid).personajes), ...Object.keys(catalogo())]);
  return [...ids].map(id => completo(groupJid, id));
}

function personaje(groupJid, id) {
  return completo(groupJid, id);
}

// Archivos de imagen de un personaje. Los personalizados con imágenes extra guardan la lista en `imagenes`; el resto usa id.jpg.
function imagenesDe(p) {
  return p.imagenes?.length ? [...p.imagenes] : [`${p.id}.jpg`];
}

// Al mostrar un personaje se elige una de sus imágenes al azar, salvo que se pase el índice (base 0).
function rutaImagen(p, indice) {
  const lista = imagenesDe(p);
  const i = indice ?? Math.floor(Math.random() * lista.length);
  return path.join(IMAGENES_DIR, lista[i]);
}

// Probabilidad por tirada de un personalizado: 1/N (por defecto N = 500).
const DEN_PREDETERMINADO = 500;
const DEN_MINIMO_AJUSTE = 150;

function probabilidadDe(p) {
  return 1 / (p.denominador || DEN_PREDETERMINADO);
}

// Lleva a 1/500 los personalizados con probabilidad menor a 1/150 (incluye los que no tienen N guardado, que valen 1/50). Devuelve cuántos cambiaron.
function ajustarProbabilidades() {
  let cambiados = 0;
  for (const p of Object.values(catalogo())) {
    if ((p.denominador || DEN_PREDETERMINADO) < DEN_MINIMO_AJUSTE) {
      p.denominador = DEN_PREDETERMINADO;
      cambiados++;
    }
  }
  if (cambiados) guardar();
  return cambiados;
}

// Suma de probabilidades de todos los personalizados del catálogo; AniList queda con el resto.
function probabilidadTotalPersonalizados() {
  return Object.values(catalogo()).reduce((suma, p) => suma + probabilidadDe(p), 0);
}

function personalizadoPorId(id) {
  const p = catalogo()[id];
  return p && p.origen === 'personalizado' ? p : null;
}

// Convierte "1/N" o "N" en N. Vacío → por defecto. Devuelve null si no es un entero >= 1.
function parseDenominador(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return DEN_PREDETERMINADO;
  const n = Number(t.replace(/^1\s*\/\s*/, ''));
  return Number.isInteger(n) && n >= 1 ? n : null;
}

// ¿Cabe la probabilidad 1/den sin que los personalizados (excluyendo excluyeId) pasen del 100 %?
function probabilidadCabe(den, excluyeId) {
  const otras = Object.values(catalogo()).filter(p => p.id !== excluyeId).reduce((s, p) => s + probabilidadDe(p), 0);
  return otras + 1 / den <= 1 + 1e-9;
}

// Campo editable → propiedad del personalizado en el catálogo.
const CAMPOS_EDITABLES = { nombre: 'nombre', fuente: 'fuente', valor: 'valor', genero: 'genero', probabilidad: 'denominador' };

// Cambia un campo del catálogo. Al cambiar el valor base también se actualiza en cada grupo donde ya tenga valor propio.
function editarPersonalizado(id, campo, valor) {
  const prop = CAMPOS_EDITABLES[campo];
  catalogo()[id][prop] = valor;
  if (prop === 'valor') {
    for (const g of Object.values(datos)) if (g?.estado?.[id]) g.estado[id].valor = valor;
  }
  guardar();
}

// Copias de seguridad de !gacha reset: { [groupJid]: [{ creado, grupo }] }. Cada reset apila una; !gacha restore saca la última.
function respaldosDe(groupJid) {
  if (!datos[CLAVE_RESPALDOS] || typeof datos[CLAVE_RESPALDOS] !== 'object') datos[CLAVE_RESPALDOS] = {};
  return (datos[CLAVE_RESPALDOS][groupJid] ||= []);
}

// Reinicia el progreso del grupo: externos (AniList/RAWG), dueños y valores de personalizados, cooldowns y rolls pendientes. El interruptor de activo se conserva.
function reiniciarGrupo(groupJid) {
  const g = grupo(groupJid);
  const externos = Object.keys(g.personajes).length;
  respaldosDe(groupJid).push({ creado: Date.now(), grupo: g });
  datos[groupJid] = { personajes: {}, cooldowns: {}, activo: g.activo };
  for (const [msgId, r] of rolls) if (r.groupJid === groupJid) rolls.delete(msgId);
  guardar();
  return externos;
}

// Devuelve el grupo a como estaba antes del último reset. El interruptor de activo se conserva. Devuelve null si no hay copia.
function restaurarGrupo(groupJid) {
  const pila = respaldosDe(groupJid);
  const copia = pila.pop();
  if (!copia) return null;
  datos[groupJid] = { ...copia.grupo, activo: grupo(groupJid).activo };
  guardar();
  return copia;
}

// Personalizados del catálogo con ese nombre (sin tildes ni mayúsculas).
function personalizadosConNombre(nombre) {
  const q = U.normalizeText(nombre).trim();
  return Object.values(catalogo()).filter(p => p.origen === 'personalizado' && U.normalizeText(p.nombre).trim() === q);
}

// Borra un personalizado del catálogo global, sus imágenes y el dueño/valor que tenga en cada grupo.
function eliminarPersonalizado(id) {
  for (const archivo of imagenesDe(catalogo()[id])) fs.rmSync(path.join(IMAGENES_DIR, archivo), { force: true });
  delete catalogo()[id];
  for (const g of Object.values(datos)) if (g?.estado) delete g.estado[id];
  guardar();
}

// Añade una imagen extra a un personalizado. Devuelve cuántas imágenes tiene ahora.
function agregarImagen(id, imagen) {
  const def = catalogo()[id];
  const lista = imagenesDe(def);
  const archivo = `${id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
  fs.writeFileSync(path.join(IMAGENES_DIR, archivo), imagen);
  def.imagenes = [...lista, archivo];
  guardar();
  return def.imagenes.length;
}

// Quita una imagen (índice base 0). No deja al personaje sin imágenes; devuelve false si no se pudo.
function eliminarImagen(id, indice) {
  const def = catalogo()[id];
  const lista = imagenesDe(def);
  if (lista.length <= 1 || indice < 0 || indice >= lista.length) return false;
  const [archivo] = lista.splice(indice, 1);
  def.imagenes = lista;
  fs.rmSync(path.join(IMAGENES_DIR, archivo), { force: true });
  guardar();
  return true;
}

function crear({ nombre, fuente, valor, genero, denominador }, imagen) {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(path.join(IMAGENES_DIR, `${id}.jpg`), imagen);
  const p = { id, nombre, fuente, valor, genero, denominador, origen: 'personalizado', creado: Date.now() };
  catalogo()[id] = p;
  guardar();
  return { ...p, duenoJid: null };
}

// Personaje o juego de una fuente externa (AniList, RAWG). Si ya existe en el grupo se reutiliza y no se vuelve a guardar la imagen.
function crearExterno(groupJid, { id, nombre, fuente, genero, enlace, origen, valor, rareza }, imagen, actor) {
  const existente = grupo(groupJid).personajes[id];
  if (existente) return existente;
  fs.writeFileSync(path.join(IMAGENES_DIR, `${id}.jpg`), imagen);
  const p = { id, nombre, fuente, valor, rareza, genero, enlace, origen, duenoJid: null, creado: Date.now() };
  grupo(groupJid).personajes[id] = p;
  registrar(actor, { t: 'externo', groupJid, id });
  guardar();
  return p;
}

function personalizados(groupJid) {
  return listar(groupJid).filter(p => p.origen === 'personalizado');
}

// Tirada: cada personalizado tiene su probabilidad 1/N; si ninguno sale, devuelve null (le toca a AniList).
function tiradaPersonalizada(groupJid) {
  const r = Math.random();
  let acumulado = 0;
  for (const def of Object.values(catalogo())) {
    acumulado += probabilidadDe(def);
    if (r < acumulado) return personaje(groupJid, def.id);
  }
  return null;
}

// Busca por nombre sin distinguir mayúsculas ni tildes. Devuelve { personaje } | { ambiguos: [nombres] } | {}
function buscar(groupJid, texto) {
  const q = U.normalizeText(texto).trim();
  if (!q) return {};
  const todos = listar(groupJid);
  const exactos = todos.filter(p => U.normalizeText(p.nombre) === q);
  if (exactos.length === 1) return { personaje: exactos[0] };
  const candidatos = exactos.length ? exactos : todos.filter(p => U.normalizeText(p.nombre).includes(q));
  if (candidatos.length === 1) return { personaje: candidatos[0] };
  if (candidatos.length > 1) return { ambiguos: candidatos.map(p => p.nombre) };
  return {};
}

function mensajeBusqueda(res, texto) {
  if (res.ambiguos) return `🔎 Hay varios personajes que coinciden con *${texto}*: ${res.ambiguos.join(', ')}. Escribe el nombre completo.`;
  return `❌ No encontré ningún personaje llamado *${texto}*.`;
}

function esDueno(p, jid) {
  return !!p.duenoJid && U.userNum(p.duenoJid) === U.userNum(jid);
}

// El cooldown de !vote es global (por usuario, en todos los grupos). El resto es por grupo.
function cooldownsDe(groupJid, clave) {
  if (clave !== 'voto') return grupo(groupJid).cooldowns;
  if (!datos[CLAVE_COOLDOWN_VOTO]) datos[CLAVE_COOLDOWN_VOTO] = {};
  return datos[CLAVE_COOLDOWN_VOTO];
}

function restanteCooldown(groupJid, jid, clave) {
  if (modoTest(jid) && U.isBotOwner(jid)) return 0;
  const ultimo = cooldownsDe(groupJid, clave)[U.userNum(jid)]?.[clave] || 0;
  return Math.max(0, ultimo + COOLDOWNS[clave] - Date.now());
}

// Modo test por owner: { [número]: true }. Solo afecta a la owner que lo activó. Viene apagado para todas.
function mapaTest() {
  if (!datos[CLAVE_MODO_TEST] || typeof datos[CLAVE_MODO_TEST] !== 'object') datos[CLAVE_MODO_TEST] = {};
  return datos[CLAVE_MODO_TEST];
}

function modoTest(jid) {
  return !!datos[CLAVE_MODO_TEST]?.[U.userNum(jid)];
}

// Diario del modo test por owner: { [número]: [acciones] }. Solo se registran acciones de la owner en test.
function registrar(actor, entrada) {
  if (!modoTest(actor)) return;
  const num = U.userNum(actor);
  if (!datos[CLAVE_DIARIO] || typeof datos[CLAVE_DIARIO] !== 'object' || Array.isArray(datos[CLAVE_DIARIO])) datos[CLAVE_DIARIO] = {};
  (datos[CLAVE_DIARIO][num] ||= []).push(entrada);
}

function ubicar(groupJid, id) {
  return catalogo()[id] ? estadoPersonalizado(groupJid, id) : grupo(groupJid).personajes[id] || null;
}

function deshacerEntradas(entradas) {
  const imagenQuitar = id => {
    if (!Object.values(datos).some(g => g?.personajes?.[id]) && !catalogo()[id]) fs.rmSync(path.join(IMAGENES_DIR, `${id}.jpg`), { force: true });
  };
  for (const e of [...entradas].reverse()) {
    if (e.t === 'voto') {
      const o = ubicar(e.groupJid, e.id);
      if (o) o.valor -= e.sumado;
    } else if (e.t === 'reclamo') {
      const o = ubicar(e.groupJid, e.id);
      if (o && o.duenoJid === e.nuevo) o.duenoJid = e.previo;
    } else if (e.t === 'cooldown') {
      const cd = cooldownsDe(e.groupJid, e.clave);
      if (e.previo === null) {
        if (cd[e.num]) delete cd[e.num][e.clave];
      } else {
        cd[e.num] = { ...cd[e.num], [e.clave]: e.previo };
      }
    } else if (e.t === 'crear') {
      const def = catalogo()[e.id];
      if (def) for (const archivo of imagenesDe(def)) fs.rmSync(path.join(IMAGENES_DIR, archivo), { force: true });
      delete catalogo()[e.id];
      for (const g of Object.values(datos)) if (g?.estado) delete g.estado[e.id];
      imagenQuitar(e.id);
    } else if (e.t === 'externo') {
      const g = grupo(e.groupJid);
      if (g.personajes[e.id] && !g.personajes[e.id].duenoJid) {
        delete g.personajes[e.id];
        imagenQuitar(e.id);
      }
    }
  }
}

// Activar el test empieza un diario limpio para esa owner; desactivarlo deshace solo sus acciones registradas.
function setModoTest(jid, on) {
  if (on === modoTest(jid)) return;
  const num = U.userNum(jid);
  if (on) {
    mapaTest()[num] = true;
    if (!datos[CLAVE_DIARIO] || typeof datos[CLAVE_DIARIO] !== 'object' || Array.isArray(datos[CLAVE_DIARIO])) datos[CLAVE_DIARIO] = {};
    datos[CLAVE_DIARIO][num] = [];
  } else {
    deshacerEntradas(datos[CLAVE_DIARIO]?.[num] || []);
    if (datos[CLAVE_DIARIO]) delete datos[CLAVE_DIARIO][num];
    delete mapaTest()[num];
  }
  guardar();
}

// Interruptor global (solo owner). Viene encendido: si se apaga, nadie usa el gacha.
function globalActivo() {
  return datos[CLAVE_GLOBAL] !== false;
}

function setGlobalActivo(on) {
  datos[CLAVE_GLOBAL] = on;
  guardar();
}

// Interruptor por grupo (admins). Viene apagado.
function grupoActivo(groupJid) {
  return grupo(groupJid).activo === true;
}

function setGrupoActivo(groupJid, on) {
  grupo(groupJid).activo = on;
  guardar();
}

// Comandos de uso (!rw, !c, !vote…): los owners solo dependen del modo test; el resto necesita
// el global y el interruptor del grupo encendidos.
function puedeUsar(groupJid, jid) {
  if (U.isBotOwner(jid) && modoTest(jid)) return true;
  return globalActivo() && grupoActivo(groupJid);
}

function marcarCooldown(groupJid, jid, clave) {
  const cd = cooldownsDe(groupJid, clave);
  const num = U.userNum(jid);
  registrar(jid, { t: 'cooldown', groupJid, num, clave, previo: cd[num]?.[clave] ?? null });
  cd[num] = { ...cd[num], [clave]: Date.now() };
  guardar();
}

// Escribe cambios en el personaje del grupo. Los personalizados guardan dueño y valor por grupo; los externos, en el propio objeto.
function escribir(groupJid, p, cambios) {
  Object.assign(p, cambios);
  if (catalogo()[p.id]) Object.assign(estadoPersonalizado(groupJid, p.id), cambios);
  guardar();
}

function reclamar(groupJid, p, jid, actor = jid) {
  registrar(actor, { t: 'reclamo', groupJid, id: p.id, previo: p.duenoJid ?? null, nuevo: jid });
  escribir(groupJid, p, { duenoJid: jid });
}

function votar(groupJid, p, jid) {
  const sumado = Math.floor(Math.random() * (VOTO_MAX - VOTO_MIN + 1)) + VOTO_MIN;
  registrar(jid, { t: 'voto', groupJid, id: p.id, sumado });
  escribir(groupJid, p, { valor: p.valor + sumado });
  marcarCooldown(groupJid, jid, 'voto');
  return sumado;
}

// Colección de un usuario filtrada por tipo: 'waifu' (!harem) o 'juego' (!col).
function harem(groupJid, jid, tipo) {
  const esJuego = p => p.origen === 'rawg';
  const lista = listar(groupJid)
    .filter(p => esDueno(p, jid) && (tipo === 'juego') === esJuego(p))
    .sort((a, b) => b.valor - a.valor);
  const total = lista.reduce((suma, p) => suma + p.valor, 0);
  return { lista, total };
}

function textoFicha(p) {
  const estado = p.duenoJid ? `@${U.userNum(p.duenoJid)}` : 'Libre';
  return [
    `• Nombre » *${p.nombre}*`,
    `⚥ Género » *${p.genero}*`,
    `Valor » *${p.valor}*`,
    ...(p.rareza ? [`★ Rareza » *${p.rareza}*`] : []),
    `♡ Estado » *${estado}*`,
    `❖ Fuente » *${p.fuente}*`,
    ...(p.enlace ? [`🔗 ${p.enlace}`] : []),
    'El valor se obtiene mediante el !vote (nombre de personaje)',
  ].join('\n');
}

function registrarRoll(msgId, roll) {
  const ahora = Date.now();
  for (const [id, r] of rolls) if (ahora - r.creado > EXPIRA_MS) rolls.delete(id);
  rolls.set(msgId, roll);
}

function obtenerRoll(msgId) {
  return rolls.get(msgId) || null;
}

function cerrarRoll(msgId) {
  rolls.delete(msgId);
}

// Migración única: los personalizados guardados en cada grupo pasan al catálogo global.
// Su dueño y valor actuales se conservan en el grupo de origen.
function migrarPersonalizados() {
  let cambio = false;
  for (const g of Object.values(datos)) {
    if (!g?.personajes) continue;
    for (const [id, p] of Object.entries(g.personajes)) {
      if (p.origen !== 'personalizado') continue;
      if (!catalogo()[id]) {
        catalogo()[id] = { id, nombre: p.nombre, fuente: p.fuente, valor: p.valor, genero: p.genero, origen: 'personalizado', creado: p.creado };
      }
      if (!g.estado) g.estado = {};
      if (!g.estado[id]) g.estado[id] = { valor: p.valor, duenoJid: p.duenoJid };
      delete g.personajes[id];
      cambio = true;
    }
  }
  if (cambio) guardar();
}
// Migración del modo test global (formato anterior): se deshace su diario y se pasa al formato por owner, apagado.
function migrarTest() {
  if (Array.isArray(datos[CLAVE_DIARIO])) {
    deshacerEntradas(datos[CLAVE_DIARIO]);
    delete datos[CLAVE_DIARIO];
  }
  if (datos[CLAVE_MODO_TEST] !== undefined && typeof datos[CLAVE_MODO_TEST] !== 'object') datos[CLAVE_MODO_TEST] = {};
  guardar();
}
migrarTest();
migrarPersonalizados();

function formatoExacto(ms) {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h && `${h} h`, m && `${m} min`, (s || !h && !m) && `${s} s`].filter(Boolean).join(' ');
}

const ACCIONES_COOLDOWN = [
  { clave: 'rw', etiqueta: '🎴 RollWaifu (!rw)' },
  { clave: 'rg', etiqueta: '🎮 RollJuego (!rg)' },
  { clave: 'voto', etiqueta: '🗳️ Voto (!vote)' },
  { clave: 'c', etiqueta: '💖 Reclamar waifu (!c)' },
  { clave: 'cg', etiqueta: '🎮 Reclamar juego (!c)' },
];

// Estado de cada acción con cooldown para un usuario: espera en ms (0 = lista).
function estadoCooldowns(groupJid, jid) {
  return ACCIONES_COOLDOWN.map(a => ({ ...a, espera: restanteCooldown(groupJid, jid, a.clave) }));
}

module.exports = {
  PROTEGIDO_MS, EXPIRA_MS, VOTO_MIN, VOTO_MAX,
  formatoTiempo, formatoExacto, estadoCooldowns, listar, personaje, rutaImagen, imagenesDe, crear, eliminarPersonalizado, agregarImagen, eliminarImagen, personalizadosConNombre, personalizadoPorId, parseDenominador, probabilidadCabe, CAMPOS_EDITABLES, editarPersonalizado, crearExterno, personalizados, tiradaPersonalizada, probabilidadTotalPersonalizados, DEN_PREDETERMINADO, ajustarProbabilidades, reiniciarGrupo, restaurarGrupo,
  buscar, mensajeBusqueda, esDueno,
  restanteCooldown, marcarCooldown, modoTest, setModoTest, globalActivo, setGlobalActivo, grupoActivo, setGrupoActivo, puedeUsar,
  reclamar, votar, harem, textoFicha,
  registrarRoll, obtenerRoll, cerrarRoll,
};
