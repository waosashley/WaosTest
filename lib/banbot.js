const U = require('./utils');
const Mutes = require('./mutes');

// Baneos del bot por ámbito: !banbot (grupo) o !banbotc (comunidad).
// datos[ambito] = [{ nums: [número PN/LID], nombre, hasta: ms|null, faltas }]
const ARCHIVO = 'banbot.json';
const datos = U.loadJSON(ARCHIVO, {});
const guardar = () => U.saveJSON(ARCHIVO, datos);

const SANCION_INICIAL_MS = 60 * 1000;
const SANCION_REINCIDENCIA_MS = 24 * 60 * 60 * 1000;

const vigente = (entrada, ahora = Date.now()) => entrada.hasta == null || entrada.hasta > ahora;

function ambitosDe(groupJid, comunidad) {
  return [...new Set([groupJid, comunidad].filter(Boolean))];
}

// Quita los baneos caducados de un ámbito
function podar(ambito) {
  const lista = datos[ambito] || [];
  const activos = lista.filter(e => vigente(e));
  if (activos.length === lista.length) return activos;
  if (activos.length) datos[ambito] = activos;
  else delete datos[ambito];
  guardar();
  return activos;
}

// Devuelve { ambito, entrada } si el usuario está baneado del bot en este grupo o en su comunidad
function buscar(groupJid, comunidad, jid) {
  const num = U.userNum(jid);
  for (const ambito of ambitosDe(groupJid, comunidad)) {
    const entrada = podar(ambito).find(e => e.nums.includes(num));
    if (entrada) return { ambito, entrada };
  }
  return null;
}

// Un mensaje que empieza por # o . es un comando de otro bot (los del nuestro usan el prefijo configurado)
function esComandoAjeno(texto) {
  const t = (texto || '').trim();
  return /^[#.]\S/.test(t) && !U.esComando(t);
}

function banear(ambito, nums, nombre, ms = null) {
  const resto = (datos[ambito] || []).filter(e => !e.nums.some(n => nums.includes(n)));
  resto.push({ nums, nombre, hasta: ms == null ? null : Date.now() + ms, faltas: 0 });
  datos[ambito] = resto;
  guardar();
}

// Quita el baneo del ámbito indicado. Devuelve true si había uno.
function desbanear(ambito, nums) {
  const lista = datos[ambito] || [];
  const resto = lista.filter(e => !e.nums.some(n => nums.includes(n)));
  if (resto.length === lista.length) return false;
  if (resto.length) datos[ambito] = resto;
  else delete datos[ambito];
  guardar();
  return true;
}

// Baneos que aplican en el grupo: primero los del grupo y después los de la comunidad
function listar(groupJid, comunidad, ahora = Date.now()) {
  return ambitosDe(groupJid, comunidad).flatMap(ambito =>
    podar(ambito).map(e => ({
      nombre: e.nombre,
      nums: e.nums,
      comunidad: ambito !== groupJid,
      restanteMs: e.hasta == null ? null : e.hasta - ahora,
    }))
  );
}

// Primera falta: 1 minuto. Siguientes: 1 día. Si el baneo es de comunidad, el mute también lo es.
async function sancionar(sock, msg, groupJid, comunidad, senderJid, { ambito, entrada }) {
  entrada.faltas = (entrada.faltas || 0) + 1;
  guardar();
  const primera = entrada.faltas === 1;
  const ms = primera ? SANCION_INICIAL_MS : SANCION_REINCIDENCIA_MS;
  const esComunidad = ambito !== groupJid;
  Mutes.mutear(esComunidad ? comunidad : groupJid, senderJid, ms);
  try { await sock.sendMessage(groupJid, { delete: msg.key }); } catch (e) { console.error('[BANBOT] borrar:', e.message); }
  const alcance = esComunidad ? ' en toda la comunidad' : '';
  const proxima = primera ? 'La próxima vez será de 1 día.' : 'Vuelve a estar silenciado 1 día.';
  const texto = `🚫 @${U.userNum(senderJid)} estás baneado del bot, no se ejecutan tus comandos. Por usar comandos de otro bot te silencio 1 ${primera ? 'minuto' : 'día'}${alcance}. ${proxima}`;
  await sock.sendMessage(groupJid, { text: texto, mentions: [senderJid] }).catch(e => console.error('[BANBOT] aviso:', e.message));
}

module.exports = { buscar, esComandoAjeno, banear, desbanear, listar, sancionar };
