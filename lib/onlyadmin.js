const U = require('./utils');

// Activación por grupo: data/onlyAdmin.json
const activos = U.loadJSON('onlyAdmin.json', {});

function setActivo(groupJid, activo) {
  if (activo) activos[groupJid] = true;
  else delete activos[groupJid];
  U.saveJSON('onlyAdmin.json', activos);
}

function estaActivo(groupJid) {
  return !!activos[groupJid];
}

// true si el bot debe ignorar este mensaje: grupo en modo solo admins y emisor que no es admin ni la dueña principal
async function debeIgnorar(sock, msg, groupJid, senderJid) {
  if (!estaActivo(groupJid)) return false;
  if (U.esPrincipalVerdadera(senderJid, msg.key.participantAlt) || U.esTester(senderJid, msg.key.participantAlt)) return false;
  return !(await U.isSenderAdmin(sock, groupJid, senderJid).catch(() => false));
}

module.exports = { setActivo, estaActivo, debeIgnorar };
