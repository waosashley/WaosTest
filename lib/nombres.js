const U = require('./utils');

// Nombre visible (pushName) por número de usuario, persistido en data/nombres.json.
const nombres = U.loadJSON('nombres.json', {});

function registrar(jids, nombre) {
  if (!nombre) return;
  let cambio = false;
  for (const jid of jids) {
    if (!jid) continue;
    const k = U.userNum(jid);
    if (!k || nombres[k] === nombre) continue;
    nombres[k] = nombre;
    cambio = true;
  }
  if (cambio) U.saveJSON('nombres.json', nombres);
}

// Números de México: WhatsApp usa 521 + 10 dígitos, pero a veces se escriben como 52 + 10 dígitos
function variantesMexico(jid) {
  const m = /^(52|521)(\d{10})@s\.whatsapp\.net$/.exec(jid || '');
  if (!m) return [];
  return [`52${m[2]}@s.whatsapp.net`, `521${m[2]}@s.whatsapp.net`].filter(v => v !== jid);
}

// Busca el nombre probando también el alias PN/LID del usuario (en ambos sentidos) y variantes de México.
async function obtener(sock, jid) {
  const candidatos = await U.jidsDeUsuario(sock, jid);
  if (jid && !jid.endsWith('@lid')) {
    const lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(jid).catch(() => null);
    if (lid) candidatos.push(lid);
    candidatos.push(...variantesMexico(jid));
  }
  for (const j of candidatos) {
    const nombre = nombres[U.userNum(j)];
    if (nombre) return nombre;
  }
  return null;
}

module.exports = { registrar, obtener };
