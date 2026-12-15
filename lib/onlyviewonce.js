const U = require('./utils');

// Activación por grupo: data/onlyViewOnce.json
const activos = U.loadJSON('onlyViewOnce.json', {});

function setActivo(groupJid, activo) {
  if (activo) activos[groupJid] = true;
  else delete activos[groupJid];
  U.saveJSON('onlyViewOnce.json', activos);
}

function estaActivo(groupJid) {
  return !!activos[groupJid];
}

// true si es una foto o vídeo normal (no de ver una vez), desenvolviendo efímeros
function esMediaNormal(message) {
  let m = message;
  while (m?.ephemeralMessage) m = m.ephemeralMessage.message;
  if (!m || m.viewOnceMessage || m.viewOnceMessageV2 || m.viewOnceMessageV2Extension) return false;
  if (m.imageMessage?.viewOnce || m.videoMessage?.viewOnce) return false;
  return !!(m.imageMessage || m.videoMessage);
}

// Borra la foto o vídeo si el grupo tiene activado el modo solo ver una vez; true si se borró.
// Única excepción: la dueña principal.
async function procesar(sock, msg, groupJid) {
  if (!estaActivo(groupJid) || !esMediaNormal(msg.message)) return false;
  if (U.esPrincipalVerdadera(U.getSenderJid(msg), msg.key.participantAlt)) return false;
  await sock.sendMessage(groupJid, { delete: msg.key });
  return true;
}

module.exports = { setActivo, estaActivo, procesar, esMediaNormal };
