const U = require('./utils');
const { deepseekPrompt } = require('./deepseek');

// Roleplays de !ia2 por grupo: { [groupJid]: { [nombre en minúsculas]: { nombre, miembros: [{ nums, nombre }], historial: [{ n, x }] } } }
// Un usuario solo puede estar en un roleplay a la vez por grupo. Sus mensajes no entran al historial del grupo.
const ARCHIVO = 'iaRoleplay.json';
const NOMBRE_VALIDO = /^[\p{L}\p{N}_-]{1,30}$/u;
// Cuando los mensajes sin resumir superan LIMITE_CRUDO, los más antiguos (de CHUNK caracteres) se resumen en "resumen"
const LIMITE_CRUDO = 12000;
const CHUNK = 8000;
const MAX_RESUMEN = 4000;
const MAX_RESPUESTA = 4000;
const ECO_TTL_MS = 60000;

const roleplays = U.loadJSON(ARCHIVO, {});
const apagados = U.loadJSON('iaRoleplayApagados.json', {}); // { [groupJid]: true } → roleplay desactivado en el grupo
const guardar = () => U.saveJSON(ARCHIVO, roleplays);
const clave = nombre => String(nombre).toLowerCase();
const colas = new Map(); // groupJid|roleplay -> promesa del último turno, para contestar en orden
const ecos = new Set(); // groupJid|texto de respuestas del narrador que aún no llegaron como eco propio
const respuestas = new Set(U.loadJSON('iaRoleplayRespuestas.json', [])); // IDs de los mensajes del narrador, para detectar respuestas citadas
const MAX_RESPUESTAS = 2000;
const NARRADOR_POR_DEFECTO = 'Narrador';
const MODOS = ['auto', 'mencion'];

function activo(groupJid) {
  return !apagados[groupJid];
}

function cambiarActivo(groupJid, on) {
  if (on) delete apagados[groupJid];
  else apagados[groupJid] = true;
  U.saveJSON('iaRoleplayApagados.json', apagados);
}

function nombreValido(nombre) {
  return NOMBRE_VALIDO.test(nombre);
}

function numerosDe(...jids) {
  return [...new Set(jids.filter(Boolean).map(U.userNum).filter(Boolean))];
}

function listar(groupJid) {
  return Object.values(roleplays[groupJid] || {});
}

function obtener(groupJid, nombre) {
  return roleplays[groupJid]?.[clave(nombre)] ?? null;
}

function crear(groupJid, nombre) {
  if (obtener(groupJid, nombre)) return false;
  roleplays[groupJid] ??= {};
  roleplays[groupJid][clave(nombre)] = { nombre, miembros: [], historial: [], resumen: '' };
  guardar();
  return true;
}

function eliminar(groupJid, nombre) {
  if (!obtener(groupJid, nombre)) return false;
  delete roleplays[groupJid][clave(nombre)];
  if (!Object.keys(roleplays[groupJid]).length) delete roleplays[groupJid];
  guardar();
  return true;
}

// Roleplay del grupo en el que ya está alguno de estos números, o null
function rolDe(groupJid, nums) {
  return listar(groupJid).find(rp => rp.miembros.some(m => m.nums.some(n => nums.includes(n)))) || null;
}

function esMiembro(groupJid, jids) {
  return !!rolDe(groupJid, numerosDe(...jids));
}

function agregarMiembro(groupJid, nombreRol, nums, nombre) {
  const rp = obtener(groupJid, nombreRol);
  rp.miembros.push({ nums, nombre });
  guardar();
}

function quitarMiembro(groupJid, nombreRol, nums) {
  const rp = obtener(groupJid, nombreRol);
  rp.miembros = rp.miembros.filter(m => !m.nums.some(n => nums.includes(n)));
  guardar();
}

function miembroDe(rp, nums) {
  return rp.miembros.find(m => m.nums.some(n => nums.includes(n))) || null;
}

function renombrarMiembro(groupJid, nombreRol, nums, nombre) {
  const miembro = miembroDe(obtener(groupJid, nombreRol), nums);
  if (!miembro) return false;
  miembro.nombre = nombre;
  guardar();
  return true;
}

const narradorDe = rp => rp.narrador || NARRADOR_POR_DEFECTO;
const modoDe = rp => rp.modo || 'auto';

function fijarNarrador(groupJid, nombreRol, nombre) {
  obtener(groupJid, nombreRol).narrador = nombre;
  guardar();
}

function fijarModo(groupJid, nombreRol, modo) {
  obtener(groupJid, nombreRol).modo = modo;
  guardar();
}

function registrarRespuesta(id) {
  if (!id) return;
  respuestas.add(id);
  if (respuestas.size > MAX_RESPUESTAS) respuestas.delete(respuestas.values().next().value);
  U.saveJSON('iaRoleplayRespuestas.json', [...respuestas]);
}

const lineaDe = m => `${m.n}: ${m.x}`;

function anadir(rp, n, x) {
  rp.historial.push({ n, x });
}

// Contexto para la IA: el resumen de lo anterior y los mensajes aún sin resumir
function contexto(rp) {
  const recientes = rp.historial.map(lineaDe).join('\n');
  return rp.resumen ? `Resumen de lo ocurrido antes:\n${rp.resumen}\n\nMensajes recientes:\n${recientes}` : recientes;
}

async function resumir(anterior, texto) {
  const instrucciones = [
    'Eres un asistente que mantiene la memoria de un roleplay de WhatsApp.',
    'Recibirás el resumen anterior (puede estar vacío) y mensajes nuevos que se van a archivar.',
    'Devuelve un resumen actualizado que conserve lo importante: personajes y sus rasgos, lugares, objetos, decisiones, acuerdos, relaciones y la trama en curso.',
    `Responde solo con el resumen, en máximo ${MAX_RESUMEN} caracteres.`,
  ].join('\n');
  const entrada = `Resumen anterior:\n${anterior || '(vacío)'}\n\nMensajes a archivar:\n${texto}`;
  return (await deepseekPrompt(instrucciones, entrada)).slice(0, MAX_RESUMEN);
}

// Resume los mensajes más antiguos mientras el texto sin resumir supere LIMITE_CRUDO. Si falla la API, no quita nada.
async function compactar(rp) {
  for (let i = 0; i < 5; i++) {
    const total = rp.historial.reduce((s, m) => s + lineaDe(m).length + 1, 0);
    if (total <= LIMITE_CRUDO || rp.historial.length < 2) return;
    let suma = 0;
    let n = 0;
    while (n < rp.historial.length - 1 && suma < CHUNK) {
      suma += lineaDe(rp.historial[n]).length + 1;
      n++;
    }
    const viejas = rp.historial.slice(0, n).map(lineaDe).join('\n');
    try {
      rp.resumen = await resumir(rp.resumen, viejas);
    } catch (e) {
      console.error('[ROLEPLAY-RESUMEN]', e.message);
      return;
    }
    rp.historial.splice(0, n);
  }
}

function instrucciones(rp) {
  const participantes = rp.miembros.map(m => m.nombre).join(', ') || 'ninguno';
  return [
    `Eres ${narradorDe(rp)}, el narrador de un roleplay llamado "${rp.nombre}" en un grupo de WhatsApp. Participantes: ${participantes}.`,
    'El último mensaje del historial es el que debes contestar. Responde en 1 o 2 párrafos cortos, como en una conversación normal, en el idioma de los participantes.',
    'Usa el historial para mantener coherencia. No narres acciones de los personajes que nadie pidió y no decidas por ellos.',
    'Evita dramatismo forzado, frases de guion y cliffhangers constantes; si alguien solo charla o bromea, responde con naturalidad.',
    'No menciones que eres una IA.',
  ].join('\n');
}

function marcarEco(groupJid, texto) {
  const k = `${groupJid}|${texto}`;
  ecos.add(k);
  setTimeout(() => ecos.delete(k), ECO_TTL_MS).unref();
}

// Mensajes que no deben entrar al historial del grupo: los del roleplay de sus participantes y las respuestas del narrador
function excluirDeHistorial(groupJid, msg, texto) {
  if (msg.key.fromMe) {
    const k = `${groupJid}|${texto}`;
    if (!ecos.has(k)) return false;
    ecos.delete(k);
    return true;
  }
  return activo(groupJid) && esMiembro(groupJid, [U.getSenderJid(msg), msg.key.participantAlt]);
}

async function responder({ groupJid, rpNombre, miembro, texto, reply }) {
  const rp = obtener(groupJid, rpNombre);
  if (!rp) return;
  anadir(rp, miembro.nombre, texto);
  const respuesta = (await deepseekPrompt(instrucciones(rp), contexto(rp))).slice(0, MAX_RESPUESTA);
  marcarEco(groupJid, respuesta);
  const enviado = await reply({ text: respuesta });
  registrarRespuesta(enviado?.key?.id);
  anadir(rp, narradorDe(rp), respuesta);
  await compactar(rp);
  guardar();
}

// En modo "mencion" solo contesta si nombran al narrador, mencionan al bot o citan una de sus respuestas
function debeResponder(rp, msg, texto, botJids) {
  if (modoDe(rp) === 'auto') return true;
  const ctxInfo = msg.message?.extendedTextMessage?.contextInfo || {};
  if (ctxInfo.stanzaId && respuestas.has(ctxInfo.stanzaId)) return true;
  const yo = botJids.map(U.userNum).filter(Boolean);
  if ((ctxInfo.mentionedJid || []).some(j => yo.includes(U.userNum(j)))) return true;
  return new RegExp(`(^|[^\\p{L}\\p{N}_])${narradorDe(rp)}(?![\\p{L}\\p{N}_])`, 'iu').test(texto);
}

// Si el mensaje es de un participante de roleplay, la IA contesta dentro de su roleplay. Devuelve true si el mensaje se consumió.
async function procesar({ msg, groupJid, senderJid, text, reply, botJids }) {
  if (U.esComando(text) || !activo(groupJid)) return false;
  const nums = numerosDe(senderJid, msg.key.participantAlt);
  const rp = rolDe(groupJid, nums);
  if (!rp) return false;
  const miembro = miembroDe(rp, nums);
  const textoRecortado = text.slice(0, 1000);
  if (!debeResponder(rp, msg, text, botJids)) {
    // Sin respuesta, el mensaje queda en el historial del roleplay para que el narrador lo tenga en cuenta
    anadir(rp, miembro.nombre, textoRecortado);
    guardar();
    return true;
  }
  const cola = `${groupJid}|${clave(rp.nombre)}`;
  const turno = (colas.get(cola) || Promise.resolve())
    .then(() => responder({ groupJid, rpNombre: rp.nombre, miembro, texto: textoRecortado, reply }))
    .catch(e => {
      console.error('[ROLEPLAY]', e.message);
      return reply({ text: `❌ Roleplay falló: ${e.message}` });
    });
  colas.set(cola, turno);
  await turno;
  return true;
}

module.exports = {
  nombreValido, numerosDe, listar, obtener, crear, eliminar, rolDe, esMiembro, agregarMiembro, quitarMiembro, miembroDe,
  renombrarMiembro, narradorDe, modoDe, fijarNarrador, fijarModo, MODOS,
  activo, cambiarActivo, excluirDeHistorial, procesar,
};
