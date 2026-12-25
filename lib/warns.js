const U = require('./utils');

const LIMITE = 3;

function clave(groupJid, jid) {
  return `${groupJid}:${jid}`;
}

function obtener(groupJid, jid) {
  return U.warns[clave(groupJid, jid)] || 0;
}

// Suma una advertencia. Al llegar al límite expulsa y reinicia el contador.
async function advertir(sock, groupJid, jid) {
  const key = clave(groupJid, jid);
  const total = (U.warns[key] || 0) + 1;
  U.warns[key] = total;
  U.saveJSON('warns.json', U.warns);
  if (total < LIMITE) return { total, expulsado: false };

  try {
    await sock.groupParticipantsUpdate(groupJid, [jid], 'remove');
    delete U.warns[key];
    U.saveJSON('warns.json', U.warns);
    return { total, expulsado: true };
  } catch (e) {
    console.error('[WARN→KICK]', e.message);
    return { total, expulsado: false };
  }
}

function quitar(groupJid, jid) {
  const key = clave(groupJid, jid);
  if (!U.warns[key]) return false;
  delete U.warns[key];
  U.saveJSON('warns.json', U.warns);
  return true;
}

module.exports = { LIMITE, obtener, quitar, advertir };
