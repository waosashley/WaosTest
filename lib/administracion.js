const sharp = require('sharp');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const U = require('./utils');
const Apertura = require('./apertura');
const BanBot = require('./banbot');
const Datos = require('./panel-datos');
const Historial = require('./historial');
const ImageBans = require('./imagebans');
const ImageHash = require('./imagehash');
const Mutes = require('./mutes');
const Nombres = require('./nombres');
const Recientes = require('./recientes');
const StickerBans = require('./stickerbans');
const StickerHash = require('./stickerhash');
const Warns = require('./warns');
const Alertas = require('./alertas');
const EncuestaImg = require('./encuestaimg');
const { ErrorSitio } = require('./sitio');

// Administración de comunidades y grupos desde la web (!administracion): quién puede qué, y qué se puede hacer.
// Nada de lo que diga la página cuenta como permiso: antes de leer o cambiar algo se le pregunta a WhatsApp.

class ErrorPermiso extends ErrorSitio {}
const SIN_PERMISO = 'No eres admin de ese grupo o comunidad.';

const LISTA_MS = 15 * 1000;
const MAX_PERSONAS = 20;
const MAX_REGISTRO = 1000;
const ARCHIVO = 'administracion.json';
const DIA_MS = 24 * 60 * 60 * 1000;
const COLOMBIA_MS = 5 * 60 * 60 * 1000;
// Los mismos interruptores que un admin puede cambiar con comandos. La IA (gasta saldo) y el resto son de los owners.
const INTERRUPTORES = ['antilink', 'antispam', 'nsfw', 'alertas', 'onlyadmin', 'onlyviewonce', 'noviewonce', 'economy', 'gacha'];
const EFIMEROS = [0, 86400, 604800, 7776000];
const MAX_LISTA = { auto: 100, words: 300, links: 100, times: 20 };

// ---------- Identidad ----------
// Identificador completo: un LID y un número con las mismas cifras son personas distintas
const jidUsuario = jid => jidNormalizedUser(jid || '').replace(/@hosted$/, '@s.whatsapp.net').replace(/@hosted\.lid$/, '@lid');
const idsDe = p => [p.id, p.lid, p.phoneNumber].filter(Boolean).map(jidUsuario);
const esUno = (p, ids) => idsDe(p).some(j => ids.includes(j));
const esAdminEn = (meta, ids) => !!meta?.participants?.some(p => (p.admin === 'admin' || p.admin === 'superadmin') && esUno(p, ids));
const botIds = sock => [sock.user?.id, sock.user?.lid].filter(Boolean).map(jidUsuario);

// ---------- Permisos ----------
let lista = { hasta: 0, sock: null, datos: null };
function todos(sock) {
  if (lista.sock === sock && lista.hasta > Date.now()) return lista.datos;
  const datos = Promise.resolve(sock.groupFetchAllParticipating()).then(Object.values);
  lista = { hasta: Date.now() + LISTA_MS, sock, datos };
  datos.catch(() => { if (lista.datos === datos) lista.hasta = 0; });
  return datos;
}

const fresca = (sock, jid) => (sock.groupMetadataFresca || sock.groupMetadata)(jid);
const avisosDe = (metas, com) => metas.find(g => g.isCommunityAnnounce && g.linkedParent === com);
const esAdminCom = (metas, com, ids) => esAdminEn(metas.find(g => g.id === com), ids) || esAdminEn(avisosDe(metas, com), ids);

// Todo lo que administra una persona. En una comunidad entran todos sus grupos en los que esté el bot.
async function alcance(sock, ids) {
  const metas = await todos(sock);
  const coms = [...new Set(metas.map(g => (g.isCommunity ? g.id : g.linkedParent)).filter(Boolean))].filter(c => esAdminCom(metas, c, ids));
  const orden = (a, b) => (b.avisos ? 1 : 0) - (a.avisos ? 1 : 0) || a.name.localeCompare(b.name, 'es');
  const fila = g => ({ id: g.id, name: g.subject || 'Grupo sin nombre', n: g.participants.length, avisos: !!g.isCommunityAnnounce, cerrado: !!g.announce, bot: esAdminEn(g, botIds(sock)) });
  const grupos = metas.filter(g => !g.isCommunity);
  return {
    comunidades: coms.map(id => {
      const suyos = grupos.filter(g => g.linkedParent === id).map(fila).sort(orden);
      return { id, name: nombreCom(metas, id), grupos: suyos, n: miembrosCom(metas, id).length, bot: esAdminCom(metas, id, botIds(sock)) };
    }).sort(orden),
    grupos: grupos.filter(g => !coms.includes(g.linkedParent) && esAdminEn(g, ids)).map(fila).sort(orden),
  };
}

const nombreCom = (metas, id) => metas.find(g => g.id === id)?.subject || avisosDe(metas, id)?.subject || 'Comunidad';

// Comprueba con WhatsApp, en este momento, que esa persona administra `jid`. Si algo falla, no hay permiso.
async function permiso(sock, ids, jid) {
  const metas = await todos(sock).catch(() => []);
  const conocida = typeof jid === 'string' && metas.find(g => g.id === jid);
  // Una comunidad de la que el bot solo ve los grupos no trae sus propios datos
  const soloHija = !conocida && metas.some(g => g.linkedParent === jid);
  if (!ids.length || (!conocida && !soloHija)) throw new ErrorPermiso(SIN_PERMISO);
  const leer = id => fresca(sock, id).catch(() => null);
  const meta = conocida ? await leer(jid) : null;
  if (conocida && !meta) throw new ErrorPermiso('No pude comprobar tus permisos en WhatsApp. Prueba otra vez en un momento.');
  const esCom = soloHija || !!meta.isCommunity;
  if (!esCom && esAdminEn(meta, ids)) return { meta, metas, id: jid, com: null };
  const com = esCom ? jid : meta.linkedParent;
  if (com) {
    if (esCom && esAdminEn(meta, ids)) return { meta, metas, id: jid, com };
    const avisos = avisosDe(metas, com);
    if (!esCom && metas.some(g => g.id === com) && esAdminEn(await leer(com), ids)) return { meta, metas, id: jid, com: null };
    if (avisos && esAdminEn(await leer(avisos.id), ids)) return { meta, metas, id: jid, com: esCom ? com : null };
  }
  throw new ErrorPermiso(SIN_PERMISO);
}

// ---------- Encuestas con imágenes ----------
// Las envían los admins y, en los grupos donde estén aunque no sean admins, la dueña y los owners. Eso no les da permiso para nada más.
const esJefa = ids => U.esDuenaPrincipal(...ids);
async function destinos(sock, ids, { comunidades, grupos }) {
  const metas = await todos(sock);
  const suyos = new Set([...comunidades.flatMap(c => c.grupos), ...grupos].map(g => g.id));
  const jefa = esJefa(ids);
  return metas.filter(g => !g.isCommunity && !g.isCommunityAnnounce && (suyos.has(g.id) || (jefa && g.participants.some(x => esUno(x, ids)))))
    .map(g => ({ id: g.id, name: g.subject || 'Grupo sin nombre', n: g.participants.length, com: g.linkedParent ? nombreCom(metas, g.linkedParent) : '' }))
    .sort((a, b) => a.com.localeCompare(b.com, 'es') || a.name.localeCompare(b.name, 'es'));
}

async function permisoEncuesta(sock, ids, jid) {
  let p;
  try { p = await permiso(sock, ids, jid); }
  catch (e) {
    const metas = e instanceof ErrorPermiso && esJefa(ids) ? await todos(sock).catch(() => []) : [];
    const meta = metas.some(g => g.id === jid && !g.isCommunity) ? await fresca(sock, jid).catch(() => null) : null;
    if (!meta?.participants?.some(x => esUno(x, ids))) throw e;
    p = { meta, metas, id: jid, com: null };
  }
  if (p.com || p.meta.isCommunityAnnounce) throw new ErrorSitio('Elige un grupo normal: en las comunidades y sus avisos no se pueden enviar.');
  return p;
}

const MAX_OPCIONES = 12;
// fotos: Map id -> Buffer, las que subió esta misma sesión
async function enviarEncuesta(sock, p, quien, d, fotos) {
  const linea = (x, max, que) => texto(String(x ?? '').replace(/\s+/g, ' '), max, que);
  const pregunta = linea(d.pregunta, 200, 'La pregunta');
  const pedidas = Array.isArray(d.opciones) ? d.opciones : [];
  if (pedidas.length < 2 || pedidas.length > MAX_OPCIONES) throw new ErrorSitio(`Pon de 2 a ${MAX_OPCIONES} opciones.`);
  const opciones = await Promise.all(pedidas.map(async (o, i) => {
    const nombre = linea(o?.nombre, 90, `El nombre de la opción ${i + 1}`), id = String(o?.foto ?? '');
    const foto = /^p\d$/.test(id) ? await EncuestaImg.personaje(Number(id.slice(1))) : fotos.get(id);
    if (!foto) throw new ErrorSitio(`Falta la foto de «${nombre}». Súbela otra vez.`);
    return { nombre, foto };
  }));
  if (new Set(opciones.map(o => o.nombre.toLowerCase())).size < opciones.length) throw new ErrorSitio('Hay dos opciones con el mismo nombre.');
  if (p.meta.announce && !esAdminEn(p.meta, botIds(sock))) throw new ErrorSitio('Ese grupo está cerrado y el bot no es admin, así que no puede escribir.');
  esperar(`encuesta:${p.id}`, 30 * 1000, 'enviar una encuesta');
  let faltan;
  try { faltan = await EncuestaImg.enviar(sock, p.id, { pregunta, opciones, varias: d.varias === true }); }
  catch (e) {
    console.error('[ADMINISTRACION] encuesta', e.message);
    throw new ErrorSitio('WhatsApp no dejó enviar la encuesta. Prueba otra vez en un momento.');
  }
  anotar(quien, p.id, `Envió una encuesta con imágenes: «${pregunta.slice(0, 80)}${pregunta.length > 80 ? '…' : ''}»`);
  return { r: `Encuesta enviada a ${p.meta.subject || 'el grupo'}.${faltan ? ` ${faltan === 1 ? 'Una foto no se pudo enviar' : `${faltan} fotos no se pudieron enviar`}.` : ' Puede tardar un poco en aparecer.'}` };
}

// ---------- Registro ----------
const registro = U.loadJSON(ARCHIVO, []);
function anotar(quien, id, texto) {
  registro.push({ t: Date.now(), i: quien.ids, n: quien.nombre, g: id, x: texto });
  if (registro.length > MAX_REGISTRO) registro.splice(0, registro.length - MAX_REGISTRO);
  U.saveJSON(ARCHIVO, registro);
}
// El nombre lo elige cada uno, así que siempre va con el final de su número
const cola = ids => { const j = ids.find(x => x.endsWith('@s.whatsapp.net')) || ids[0]; return `…${U.userNum(j).slice(-4)}`; };
const leerRegistro = p => {
  const ids = p.com ? [p.id, ...p.metas.filter(g => g.linkedParent === p.id).map(g => g.id)] : [p.id];
  const nombre = id => (id === p.id ? '' : p.metas.find(g => g.id === id)?.subject || '');
  return registro.filter(r => ids.includes(r.g)).slice(-200).reverse().map(r => ({ t: r.t, n: `${r.n || 'Admin'} (${cola(r.i)})`, x: r.x, g: nombre(r.g) }));
};

// ---------- Leer ----------
const numero = p => U.userNum(idsDe(p).find(j => j.endsWith('@s.whatsapp.net')) || '');
const nombreDe = p => Nombres.conocido(...idsDe(p)) || (numero(p) ? `+${numero(p)}` : 'Sin nombre');
const esStaff = p => U.isBotOwner(...idsDe(p));
const esPrincipal = p => U.esPrincipalVerdadera(...idsDe(p)); // la dueña del bot: nadie la toca desde aquí

function miembros(sock, meta, ids, ambito, com) {
  const bot = botIds(sock);
  const listar = a => new Map(a ? Mutes.listar(a).map(m => [jidUsuario(m.jid), m.restanteMs]) : []);
  const mudos = listar(ambito), mudosCom = listar(com);
  const mudo = (mapa, p) => { const j = idsDe(p).find(x => mapa.has(x)); return j ? mapa.get(j) ?? 0 : undefined; };
  return meta.participants.map(p => ({
    id: p.id, n: nombreDe(p), num: numero(p), a: p.admin === 'superadmin' ? 2 : p.admin ? 1 : 0,
    m: mudo(mudos, p), mc: mudo(mudosCom, p), // ms que le quedan de silencio; 0 = permanente
    w: ambito === meta.id ? Warns.obtener(ambito, p.id) || undefined : undefined,
    b: ambito === meta.id && idsDe(p).some(j => BanBot.buscar(meta.id, com, j)) || undefined,
    yo: esUno(p, ids) || undefined, bot: esUno(p, bot) || undefined, staff: esStaff(p) || undefined, fija: esPrincipal(p) || undefined,
  }));
}

function miembrosCom(metas, com) {
  const avisos = avisosDe(metas, com);
  const vistos = new Set(), unidos = [];
  const madre = metas.find(g => g.id === com);
  for (const g of [madre, avisos, ...metas.filter(x => x.linkedParent === com && x !== avisos)].filter(Boolean)) {
    for (const p of g.participants) {
      if (idsDe(p).some(j => vistos.has(j))) continue;
      idsDe(p).forEach(j => vistos.add(j));
      // Ser admin de un grupo no es serlo de la comunidad
      unidos.push(g === madre || g === avisos ? p : { ...p, admin: null });
    }
  }
  return unidos;
}

const ajustesDe = (sock, meta) => ({
  name: meta.subject || '', desc: meta.desc || '', cerrado: !!meta.announce, restringido: !!meta.restrict, anaden: !!meta.memberAddMode,
  aprobacion: !!meta.joinApprovalMode, efimeros: meta.ephemeralDuration || 0, creado: meta.creation ? meta.creation * 1000 : null, bot: esAdminEn(meta, botIds(sock)),
});

// Ajustes del bot en ese grupo que puede ver y cambiar un admin
async function ajustesBot(sock, meta) {
  const g = await Datos.leerGrupo(sock, meta);
  return {
    on: Object.fromEntries(INTERRUPTORES.map(k => [k, g.on[k]])), avisosSticker: g.warns.stickers,
    hi: g.hi, bye: g.bye, auto: g.auto, words: g.words, links: g.links, silent: g.silent, times: g.times,
  };
}

async function leerGrupo(sock, ids, p) {
  const { meta } = p;
  const com = meta.linkedParent || null;
  const presentes = new Set(meta.participants.flatMap(idsDe));
  const numeros = new Set([...presentes].map(U.userNum));
  const ausente = jid => ({ id: jid, n: Nombres.conocido(jid) || `Alguien que ya no está (…${U.userNum(jid).slice(-4)})` });
  return {
    id: meta.id, com: com && nombreCom(p.metas, com), avisos: !!meta.isCommunityAnnounce, wa: ajustesDe(sock, meta), pendientes: Apertura.programadas(meta.id),
    miembros: miembros(sock, meta, ids, meta.id, com),
    // Sanciones de gente que ya se fue: siguen puestas si vuelve
    fuera: {
      mudos: Mutes.listar(meta.id).filter(m => !presentes.has(jidUsuario(m.jid))).map(m => ({ ...ausente(m.jid), m: m.restanteMs ?? 0 })),
      banbot: BanBot.listar(meta.id, null).filter(b => !b.nums.some(n => numeros.has(n))).map(b => ({ id: b.nums.join(','), n: b.nombre })),
    },
    bot: await ajustesBot(sock, meta), categorias: Alertas.CATEGORIAS.map(c => [c.id, c.nombre]),
  };
}

function leerComunidad(sock, ids, p) {
  const base = p.meta || { id: p.id, subject: nombreCom(p.metas, p.id), participants: [] };
  const suyos = p.metas.filter(g => g.linkedParent === p.id);
  const unidos = { ...base, participants: miembrosCom(p.metas, p.id) };
  const donde = new Map();
  suyos.forEach((g, i) => { if (!g.isCommunityAnnounce) for (const x of g.participants) for (const j of idsDe(x)) donde.set(j, [...(donde.get(j) || []), i]); });
  return {
    id: p.id, wa: { ...ajustesDe(sock, base), bot: esAdminCom(p.metas, p.id, botIds(sock)), completa: !!p.meta },
    grupos: suyos.map(g => ({ id: g.id, name: g.subject || 'Grupo sin nombre', n: g.participants.length, avisos: !!g.isCommunityAnnounce, cerrado: !!g.announce, bot: esAdminEn(g, botIds(sock)) })),
    miembros: miembros(sock, unidos, ids, p.id, null).map((m, i) => ({ ...m, g: [...new Set(idsDe(unidos.participants[i]).flatMap(j => donde.get(j) || []))] })),
  };
}

async function solicitudes(sock, p) {
  if (!p.meta) return [];
  let filas;
  try { filas = await sock.groupRequestParticipantsList(p.id); } catch { return []; }
  return filas.map(x => {
    const q = { id: x.jid, phoneNumber: x.phone_number };
    return { id: x.jid, n: nombreDe(q), num: numero(q), t: Number(x.request_time) * 1000 || null, por: x.request_method === 'LinkedGroupJoin' ? 'Desde la comunidad' : x.request_method === 'NonAdminAdd' ? 'La añadió otra persona' : 'Con el enlace' };
  });
}

function actividad(p, dias, ahora = Date.now()) {
  const hoy = Math.floor((ahora - COLOMBIA_MS) / DIA_MS);
  const d = Historial.actividadGrupo(p.id, (hoy - dias + 1) * DIA_MS + COLOMBIA_MS, COLOMBIA_MS);
  const porDia = new Map(d.dias.map(x => [x.dia, x.n])), horas = Array(24).fill(0);
  for (const h of d.horas) horas[h.hora] = h.n;
  return {
    dias: Array.from({ length: dias }, (_, i) => [(hoy - dias + 1 + i) * DIA_MS, porDia.get(hoy - dias + 1 + i) || 0]),
    horas, total: d.dias.reduce((a, b) => a + b.n, 0), personas: d.personas.length, top: d.personas.slice(0, 10).map(x => [x.nombre, x.n]),
  };
}

// Lo que está prohibido en este grupo, venga de él, de la comunidad o de todos
const baneadosEn = p => Datos.listarBaneados().filter(b => b.g.includes(p.id) || b.all || (p.meta.linkedParent && b.com.includes(p.meta.linkedParent)));
const baneados = p => baneadosEn(p).map(b => ({
  id: b.id, t: b.t, n: b.n, s: b.s, img: b.img, snd: b.snd, aqui: b.g.includes(p.id), de: b.all ? 'Todos los grupos' : b.com.length && !b.g.includes(p.id) ? 'La comunidad' : '', off: b.off.includes(p.id),
}));
const mediaDe = (p, ruta) => (baneadosEn(p).some(b => b.img === ruta || b.snd === ruta) ? Datos.mediaBaneada(...ruta.split('/').slice(1)) : null);

// ---------- Guardar los ajustes del bot ----------
async function guardar(sock, plugins, p, quien, { antes = {}, despues = {} }) {
  if (p.com) throw new ErrorSitio('Esos ajustes son de cada grupo.');
  const base = await Datos.leerGrupo(sock, p.meta);
  // Solo pasan los campos que un admin puede tocar; lo demás se queda como está
  const recortar = x => ({
    ...base,
    on: { ...base.on, ...Object.fromEntries(INTERRUPTORES.filter(k => typeof x?.on?.[k] === 'boolean').map(k => [k, x.on[k]])) },
    warns: { ...base.warns, stickers: typeof x?.avisosSticker === 'boolean' ? x.avisosSticker : base.warns.stickers },
    ...Object.fromEntries(['hi', 'bye'].map(k => [k, x?.[k] && typeof x[k] === 'object' ? { on: x[k].on === true, text: String(x[k].text ?? '') } : base[k]])),
    ...Object.fromEntries(['auto', 'words', 'links', 'silent', 'times'].map(k => [k, Array.isArray(x?.[k]) ? x[k] : base[k]])),
  });
  const a = recortar(antes), d = recortar(despues);
  for (const [k, max] of Object.entries(MAX_LISTA)) if (d[k].length > max && d[k].length > a[k].length) throw new ErrorSitio(`Hay demasiados elementos en una lista (máximo ${max}).`);
  if ([...a.auto, ...d.auto, ...a.times, ...d.times].some(x => !Array.isArray(x)) || [...a.words, ...d.words, ...a.silent, ...d.silent].some(x => typeof x !== 'string')) throw new ErrorSitio('La petición no es válida.');
  const tareas = await Datos.prepararGrupo(sock, plugins, a, d);
  if (!tareas.length) return;
  for (const t of tareas) t();
  const NOMBRES = { on: 'protección y funciones', warns: 'avisos por stickers', hi: 'bienvenida', bye: 'despedida', auto: 'respuestas automáticas', words: 'palabras prohibidas', links: 'quién puede enviar enlaces', silent: 'tipos de alerta', times: 'horarios' };
  anotar(quien, p.id, `Cambió: ${Object.keys(NOMBRES).filter(k => JSON.stringify(a[k]) !== JSON.stringify(d[k])).map(k => NOMBRES[k]).join(', ')}.`);
}

// ---------- Acciones ----------
const enUso = new Map(); // clave -> hasta cuándo hay que esperar
function esperar(clave, ms, que) {
  const resta = (enUso.get(clave) || 0) - Date.now();
  if (resta > 0) throw new ErrorSitio(`Espera ${Math.ceil(resta / 1000)} s para ${que} otra vez en este grupo.`);
  enUso.set(clave, Date.now() + ms);
}

const texto = (x, max, que, vacio = false) => {
  const t = String(x ?? '').trim();
  if (!t && !vacio) throw new ErrorSitio(`${que} no puede quedar vacío.`);
  if (t.length > max) throw new ErrorSitio(`${que} es demasiado largo (máximo ${max} caracteres).`);
  return t;
};
function duracion(x) {
  if (!x) return null;
  const ms = Mutes.parseDuracion(x);
  if (!ms || ms > 365 * DIA_MS) throw new ErrorSitio('Ese tiempo no es válido.');
  return ms;
}
const porTiempo = ms => (ms == null ? '' : ` por ${Mutes.formatoRestante(ms)}`);

// Personas elegidas en la página, buscadas entre los miembros de verdad
async function elegidas(c, d, { max = MAX_PERSONAS, protegido = true, admins = false, staff = false } = {}) {
  const pedidas = Array.isArray(d.personas) ? [...new Set(d.personas)] : [];
  if (!pedidas.length) throw new ErrorSitio('Elige al menos a una persona.');
  if (pedidas.length > max) throw new ErrorSitio(`Como mucho ${max} ${max === 1 ? 'persona' : 'personas'} a la vez.`);
  const gente = c.p.com ? miembrosCom(c.p.metas, c.p.id) : c.p.meta.participants;
  return Promise.all(pedidas.map(async id => {
    const x = gente.find(m => m.id === id);
    if (!x) throw new ErrorSitio('Una de esas personas ya no está. Actualiza la página.');
    if (!protegido) return x;
    if (esUno(x, c.ids)) throw new ErrorSitio('No puedes hacértelo a ti.');
    if (esUno(x, botIds(c.sock))) throw new ErrorSitio('No se lo puedes hacer al bot.');
    const pn = x.id.endsWith('@lid') && await Promise.resolve(c.sock.signalRepository?.lidMapping?.getPNForLID?.(x.id)).catch(() => null);
    if (esPrincipal(x) || U.esPrincipalVerdadera(pn)) throw new ErrorSitio(`${nombreDe(x)} es la dueña del bot: no se le puede hacer eso.`);
    if (!staff && (esStaff(x) || U.isBotOwner(pn))) throw new ErrorSitio(`${nombreDe(x)} es del staff del bot: no se le puede hacer eso.`);
    if (!admins && x.admin) throw new ErrorSitio(`${nombreDe(x)} es admin: primero hay que quitarle el cargo.`);
    return x;
  }));
}
const nombres = xs => xs.map(nombreDe).join(', ');

async function cambiarGente(c, xs, accion) {
  const f = c.p.com ? 'communityParticipantsUpdate' : 'groupParticipantsUpdate';
  const r = await c.sock[f](c.p.id, xs.map(x => x.id), accion);
  const bien = xs.filter(x => (r || []).some(y => String(y.status) === '200' && idsDe({ id: y.jid, phoneNumber: y.phoneNumber }).some(j => idsDe(x).includes(j))));
  if (!bien.length) throw new ErrorSitio('WhatsApp no lo permitió.');
  return bien;
}
const faltan = (xs, bien) => (bien.length < xs.length ? ` WhatsApp no lo permitió con ${nombres(xs.filter(x => !bien.includes(x)))}.` : '');

// bot: hace falta que el bot sea admin. grupo / com: dónde vale (por defecto, en los dos).
// Cada una devuelve { r: respuesta para la página, x: línea del registro, ...datos }
const ACCIONES = {
  expulsar: { bot: true, async run(c, d) {
    const xs = await elegidas(c, d, { admins: true, staff: true }); // también al staff del bot, sea admin o no
    const bien = await cambiarGente(c, xs, 'remove');
    const x = `Expulsó${c.p.com ? ' de toda la comunidad' : ''} a ${nombres(bien)}.`;
    return { r: `Expulsé a ${nombres(bien)}.${faltan(xs, bien)}`, x };
  } },
  haceradmin: { bot: true, async run(c, d) {
    const xs = await elegidas(c, d, { protegido: false });
    const bien = await cambiarGente(c, xs, 'promote');
    return { r: `${nombres(bien)}: ya es admin.${faltan(xs, bien)}`, x: `Hizo admin${c.p.com ? ' de la comunidad' : ''} a ${nombres(bien)}.` };
  } },
  quitaradmin: { bot: true, async run(c, d) {
    const xs = await elegidas(c, d, { admins: true });
    const bien = await cambiarGente(c, xs, 'demote');
    return { r: `${nombres(bien)}: ya no es admin.${faltan(xs, bien)}`, x: `Quitó el admin${c.p.com ? ' de la comunidad' : ''} a ${nombres(bien)}.` };
  } },
  silenciar: { async run(c, d) {
    const xs = await elegidas(c, d), ms = duracion(d.tiempo);
    // En la comunidad vale para todos sus grupos, y cada uno puede nombrar a la persona de otra forma
    for (const x of xs) for (const j of c.p.com ? idsDe(x) : [x.id]) Mutes.mutear(c.p.id, j, ms);
    return { r: `Silencié a ${nombres(xs)}${porTiempo(ms)}.`, x: `Silenció${c.p.com ? ' en toda la comunidad' : ''} a ${nombres(xs)}${porTiempo(ms)}.` };
  } },
  hablar: { run(c, d) {
    const id = String(d.persona || '');
    const gente = c.p.com ? miembrosCom(c.p.metas, c.p.id) : c.p.meta.participants;
    const x = gente.find(m => m.id === id);
    const ids = x ? idsDe(x) : [id];
    const quitados = Mutes.listar(c.p.id).filter(m => ids.includes(jidUsuario(m.jid)) || m.jid === id);
    if (!quitados.length) throw new ErrorSitio('Esa persona ya no estaba silenciada aquí.');
    for (const m of quitados) Mutes.desmutear(c.p.id, m.jid);
    const n = x ? nombreDe(x) : Nombres.conocido(id) || 'alguien que ya no está';
    return { r: `${n} ya puede hablar.`, x: `Quitó el silencio a ${n}.` };
  } },
  advertir: { grupo: true, async run(c, d) {
    const [x] = await elegidas(c, d, { max: 1 });
    const { total, expulsado } = await Warns.advertir(c.sock, c.p.id, x.id);
    await c.sock.sendMessage(c.p.id, { text: `⚠️ @${U.userNum(x.id)} tiene ${total}/${Warns.LIMITE} advertencias.${expulsado ? ' Llegó al límite y salió del grupo.' : ''}`, mentions: [x.id] }).catch(e => console.error('[ADMINISTRACION]', e.message));
    return { r: `${nombreDe(x)} tiene ${total} de ${Warns.LIMITE} advertencias.${expulsado ? ' Llegó al límite y salió del grupo.' : ''}`, x: `Advirtió a ${nombreDe(x)} (${total}/${Warns.LIMITE})${expulsado ? ' y salió del grupo' : ''}.` };
  } },
  perdonar: { grupo: true, async run(c, d) {
    const [x] = await elegidas(c, d, { max: 1, protegido: false });
    if (!Warns.quitar(c.p.id, x.id)) throw new ErrorSitio('No tenía advertencias.');
    return { r: `Quité las advertencias de ${nombreDe(x)}.`, x: `Quitó las advertencias de ${nombreDe(x)}.` };
  } },
  banbot: { grupo: true, async run(c, d) {
    const xs = await elegidas(c, d), ms = duracion(d.tiempo);
    for (const x of xs) BanBot.banear(c.p.id, idsDe(x).map(U.userNum), nombreDe(x), ms);
    return { r: `El bot ignorará a ${nombres(xs)}${porTiempo(ms)}.`, x: `Prohibió usar el bot a ${nombres(xs)}${porTiempo(ms)}.` };
  } },
  unbanbot: { grupo: true, run(c, d) {
    const x = c.p.meta.participants.find(m => m.id === d.persona);
    const nums = x ? idsDe(x).map(U.userNum) : String(d.persona || '').split(',');
    const e = BanBot.listar(c.p.id, null).find(b => b.nums.some(n => nums.includes(n)));
    if (!e || !BanBot.desbanear(c.p.id, nums)) throw new ErrorSitio('Ese bloqueo no es de este grupo, así que no se puede quitar desde aquí.');
    return { r: `${e.nombre} ya puede usar el bot.`, x: `Dejó usar el bot otra vez a ${e.nombre}.` };
  } },
  borrar: { bot: true, grupo: true, async run(c, d) {
    const [x] = await elegidas(c, d, { max: 1 });
    const ms = duracion(d.tiempo);
    const claves = [...new Map(idsDe(x).flatMap(j => Recientes.obtener(c.p.id, j, ms)).map(k => [k.id, k])).values()].slice(-100);
    if (!claves.length) throw new ErrorSitio('No hay mensajes recientes de esa persona. El bot solo recuerda los que vio desde que arrancó.');
    let n = 0;
    for (const key of claves) {
      try { await c.sock.sendMessage(c.p.id, { delete: key }); n++; } catch (e) { console.error('[ADMINISTRACION]', e.message); }
      await U.sleep(c.pausaMs);
    }
    for (const j of idsDe(x)) Recientes.olvidar(c.p.id, j, claves);
    return { r: `Borré ${n} mensaje${n === 1 ? '' : 's'} de ${nombreDe(x)}.`, x: `Borró ${n} mensaje${n === 1 ? '' : 's'} de ${nombreDe(x)}.` };
  } },
  agregar: { bot: true, grupo: true, async run(c, d) {
    const nums = [...new Set(String(d.numeros || '').split(/[,;\n]+/).map(x => x.replace(/\D/g, '')).filter(Boolean))];
    if (!nums.length || nums.some(n => n.length < 8 || n.length > 15)) throw new ErrorSitio('Escribe los números con el prefijo del país, separados por comas.');
    if (nums.length > 5) throw new ErrorSitio('Como mucho 5 números a la vez.');
    esperar(`agregar:${c.p.id}`, 60 * 1000, 'añadir gente');
    const hay = (await c.sock.onWhatsApp(...nums.map(n => `${n}@s.whatsapp.net`)) || []).filter(r => r.exists).map(r => r.jid);
    if (!hay.length) throw new ErrorSitio('Ninguno de esos números tiene WhatsApp.');
    const r = await c.sock.groupParticipantsUpdate(c.p.id, hay, 'add');
    const n = r.filter(x => String(x.status) === '200').length;
    if (!n) throw new ErrorSitio('No se pudo añadir a nadie: su privacidad no lo permite o ya están. Envíales el enlace del grupo.');
    return { r: `Añadí a ${n} de ${nums.length}.${n < nums.length ? ' Al resto envíale el enlace del grupo.' : ''}`, x: `Añadió a ${n} ${n === 1 ? 'persona' : 'personas'}.` };
  } },
  solicitud: { bot: true, async run(c, d) {
    const pedidas = new Map((await solicitudes(c.sock, c.p)).map(s => [s.id, s]));
    const xs = (Array.isArray(d.personas) ? d.personas : []).filter(id => pedidas.has(id)).slice(0, 50);
    if (!xs.length) throw new ErrorSitio('Esa solicitud ya no está pendiente.');
    const r = await c.sock.groupRequestParticipantsUpdate(c.p.id, xs, d.aceptar === true ? 'approve' : 'reject');
    const n = r.filter(x => String(x.status) === '200').length;
    if (!n) throw new ErrorSitio('WhatsApp no lo permitió.');
    const que = d.aceptar === true ? 'Acept' : 'Rechaz', s = n === 1 ? '1 solicitud' : `${n} solicitudes`;
    return { r: `${que}é ${s}.`, x: `${que}ó ${s}: ${xs.map(id => pedidas.get(id).n).join(', ').slice(0, 200)}.` };
  } },
  abrir: { bot: true, grupo: true, run: (c, d) => abrirCerrar(c, d, 'open') },
  cerrar: { bot: true, grupo: true, run: (c, d) => abrirCerrar(c, d, 'close') },
  cancelar: { grupo: true, run(c, d) {
    if (!['open', 'close'].includes(d.que) || !Apertura.cancelar(c.p.id, d.que)) throw new ErrorSitio('Ya no estaba programado.');
    const q = d.que === 'open' ? 'la apertura' : 'el cierre';
    return { r: `Cancelé ${q}.`, x: `Canceló ${q} del grupo.` };
  } },
  todos: { com: true, async run(c, d) {
    const cerrar = d.cerrar === true;
    const gs = c.p.metas.filter(g => g.linkedParent === c.p.id && !g.isCommunityAnnounce && !!g.announce !== cerrar && esAdminEn(g, botIds(c.sock)));
    let n = 0;
    for (const g of gs) {
      try { await c.sock.groupSettingUpdate(g.id, cerrar ? 'announcement' : 'not_announcement'); n++; } catch (e) { console.error('[ADMINISTRACION]', e.message); }
      await U.sleep(c.pausaMs);
    }
    if (!n) throw new ErrorSitio(`No había ningún grupo que ${cerrar ? 'cerrar' : 'abrir'} donde el bot sea admin.`);
    const x = `${cerrar ? 'Cerr' : 'Abr'}${cerrar ? 'ó' : 'ió'} ${n} grupo${n === 1 ? '' : 's'} de la comunidad.`;
    return { r: `${cerrar ? 'Cerré' : 'Abrí'} ${n} grupo${n === 1 ? '' : 's'}.`, x };
  } },
  nombre: { bot: true, async run(c, d) {
    const n = texto(d.texto, 100, 'El nombre');
    await c.sock.groupUpdateSubject(c.p.id, n);
    return { r: 'Nombre cambiado.', x: `Cambió el nombre a «${n}».` };
  } },
  descripcion: { bot: true, async run(c, d) {
    await c.sock.groupUpdateDescription(c.p.id, texto(d.texto, 2048, 'La descripción', true) || undefined);
    return { r: 'Descripción cambiada.', x: 'Cambió la descripción.' };
  } },
  ajuste: { bot: true, grupo: true, async run(c, d) {
    const si = d.valor === true, id = c.p.id, s = c.sock;
    if (d.que === 'restringido') { await s.groupSettingUpdate(id, si ? 'locked' : 'unlocked'); return { r: 'Guardado.', x: si ? 'Solo los admins pueden editar la info del grupo.' : 'Todos pueden editar la info del grupo.' }; }
    if (d.que === 'anaden') { await s.groupMemberAddMode(id, si ? 'all_member_add' : 'admin_add'); return { r: 'Guardado.', x: si ? 'Todos pueden añadir gente.' : 'Solo los admins pueden añadir gente.' }; }
    if (d.que === 'aprobacion') { await s.groupJoinApprovalMode(id, si ? 'on' : 'off'); return { r: 'Guardado.', x: si ? 'Los admins aprueban a quien entra.' : 'Se entra sin aprobación.' }; }
    if (d.que === 'efimeros' && EFIMEROS.includes(d.valor)) { await s.groupToggleEphemeral(id, d.valor); return { r: 'Guardado.', x: d.valor ? `Mensajes temporales de ${d.valor / 86400} día${d.valor === 86400 ? '' : 's'}.` : 'Apagó los mensajes temporales.' }; }
    throw new ErrorSitio('Ese ajuste no existe.');
  } },
  enlace: { bot: true, async run(c, d) {
    const nuevo = d.nuevo === true;
    const codigo = await c.sock[nuevo ? 'groupRevokeInvite' : 'groupInviteCode'](c.p.id);
    if (!codigo) throw new ErrorSitio('WhatsApp no dio el enlace.');
    return { r: nuevo ? 'El enlace anterior ya no sirve.' : '', x: nuevo ? 'Reinició el enlace de invitación.' : null, enlace: `https://chat.whatsapp.com/${codigo}` };
  } },
  aviso: { grupo: true, async run(c, d) {
    const t = texto(d.texto, 3000, 'El mensaje');
    esperar(`aviso:${c.p.id}`, 30 * 1000, 'enviar un mensaje');
    // Va firmado: el mensaje sale del bot, pero se sabe quién lo escribió
    const yo = c.p.meta.participants.find(x => esUno(x, c.ids))?.id || c.ids[0];
    await c.sock.sendMessage(c.p.id, { text: `📢 ${t}\n\n— Enviado por @${U.userNum(yo)}`, mentions: [...new Set([yo, ...(d.mencionar === true ? c.p.meta.participants.map(x => x.id) : [])])] });
    return { r: 'Mensaje enviado.', x: `Envió un mensaje${d.mencionar === true ? ' mencionando a todos' : ''}: «${t.slice(0, 80)}${t.length > 80 ? '…' : ''}»` };
  } },
  desbanear: { grupo: true, async run(c, d) {
    const b = baneadosEn(c.p).find(x => x.id === d.id);
    if (!b) throw new ErrorSitio('Eso ya no está prohibido aquí.');
    await U.comunidadDe(c.sock, c.p.id).catch(() => null); // deja anotada la comunidad: así también levanta aquí los baneos de ella
    const [Lib, Huellas] = b.t === 'imagen' ? [ImageBans, ImageHash] : [StickerBans, StickerHash];
    Lib.desbanearGrupo(c.p.id, b.hashes);
    for (const h of b.hashes) if (!Lib.estaBaneadoEnAlgunLado(h)) Huellas.quitar(h);
    return { r: `${b.n}: ya se puede enviar en este grupo.`, x: `Permitió ${b.n.toLowerCase()}.` };
  } },
};

async function abrirCerrar(c, d, accion) {
  const abre = accion === 'open';
  if (d.tiempo) {
    const ms = Apertura.parseTiempo(String(d.tiempo));
    if (!ms || ms > Apertura.MAX_MS) throw new ErrorSitio('Escribe un tiempo como 30m o 1h30m, de 7 días como mucho.');
    Apertura.programar(c.p.id, accion, ms);
    return { r: `El grupo se ${abre ? 'abrirá' : 'cerrará'} en ${Apertura.formatear(ms)}.`, x: `Programó ${abre ? 'la apertura' : 'el cierre'} del grupo en ${Apertura.formatear(ms)}.` };
  }
  await c.sock.groupSettingUpdate(c.p.id, abre ? 'not_announcement' : 'announcement');
  Apertura.cancelar(c.p.id, accion);
  return { r: abre ? 'Grupo abierto: todos pueden escribir.' : 'Grupo cerrado: solo escriben los admins.', x: abre ? 'Abrió el grupo.' : 'Cerró el grupo.' };
}

const botEsAdmin = (sock, p) => (p.com ? esAdminCom([...p.metas.filter(g => g.id !== p.id), p.meta].filter(Boolean), p.id, botIds(sock)) : esAdminEn(p.meta, botIds(sock)));

// `p` viene de permiso(), recién comprobado
async function hacer(sock, p, quien, d, { pausaMs = 300 } = {}) {
  const nombre = String(d.a || '');
  const accion = Object.hasOwn(ACCIONES, nombre) && ACCIONES[nombre];
  if (!accion || (accion.grupo && p.com) || (accion.com && !p.com)) throw new ErrorSitio('Eso no se puede hacer aquí.');
  if (accion.bot && !botEsAdmin(sock, p)) throw new ErrorSitio('El bot no es admin aquí, así que WhatsApp no le deja hacerlo.');
  let r;
  try { r = await accion.run({ sock, p, ids: quien.ids, pausaMs }, d); }
  catch (e) {
    if (e instanceof ErrorSitio) throw e;
    console.error('[ADMINISTRACION]', nombre, e.message);
    throw new ErrorSitio('WhatsApp no lo permitió. Prueba otra vez en un momento.');
  }
  finally { lista.hasta = 0; }
  if (r.x) anotar(quien, p.id, r.x);
  const { x, ...resto } = r;
  return resto;
}

async function cambiarFoto(sock, p, quien, datos) {
  if (!botEsAdmin(sock, p)) throw new ErrorSitio('El bot no es admin aquí, así que WhatsApp no le deja hacerlo.');
  let img;
  try { img = await sharp(datos, { limitInputPixels: 50e6 }).rotate().resize(640, 640, { fit: 'cover' }).flatten({ background: '#fff' }).jpeg({ quality: 88 }).toBuffer(); }
  catch { throw new ErrorSitio('Ese archivo no es una imagen que se pueda usar.'); }
  try { await sock.updateProfilePicture(p.id, img); }
  catch (e) { console.error('[ADMINISTRACION] foto', e.message); throw new ErrorSitio('WhatsApp no dejó cambiar la foto.'); }
  anotar(quien, p.id, 'Cambió la foto.');
}

module.exports = {
  ErrorPermiso, jidUsuario, alcance, permiso, leerGrupo, leerComunidad, solicitudes, actividad, baneados, mediaDe, leerRegistro, guardar, hacer, cambiarFoto, destinos, permisoEncuesta, enviarEncuesta,
  olvidarLista: () => { lista.hasta = 0; },
};
