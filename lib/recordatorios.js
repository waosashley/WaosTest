const U = require('./utils');

// Recordatorios pendientes: [{ id, groupJid, jid, texto, at }] (at = timestamp en ms)
const ARCHIVO = 'recordatorios.json';
const pendientes = U.loadJSON(ARCHIVO, []);
const MAX_MS = 7 * 24 * 60 * 60 * 1000;
let sockRef = null;

const guardar = () => U.saveJSON(ARCHIVO, pendientes);

async function disparar(item) {
  pendientes.splice(pendientes.indexOf(item), 1);
  guardar();
  if (!sockRef) return;
  await sockRef.sendMessage(item.groupJid, {
    text: `⏰ @${U.userNum(item.jid)} recordatorio: ${item.texto}`,
    mentions: [item.jid],
  }).catch(e => console.error('[RECORDAR]', e.message));
}

// setTimeout no admite más de ~24 días; con el máximo de 7 días no hace falta trocearlo
function armar(item) {
  const espera = Math.max(0, item.at - Date.now());
  setTimeout(() => disparar(item), espera);
}

function programar({ groupJid, jid, texto, ms }) {
  if (ms > MAX_MS) return false;
  const item = { id: Date.now().toString(36), groupJid, jid, texto, at: Date.now() + ms };
  pendientes.push(item);
  guardar();
  armar(item);
  return true;
}

// Llamar al conectar: reanuda los recordatorios guardados antes de un reinicio
function arrancar(sock) {
  sockRef = sock;
  for (const item of [...pendientes]) armar(item);
}

module.exports = { programar, arrancar, MAX_MS };
