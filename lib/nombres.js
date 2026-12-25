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

// Persona del grupo a la que corresponde un número escrito a mano o una mención, con o sin el 1 de México. Null si no está.
async function enGrupo(sock, groupJid, jid) {
  const buscados = [jid, ...variantesMexico(jid)];
  const { participants } = await sock.groupMetadata(groupJid);
  return participants.find(p => [p.id, p.lid, p.phoneNumber].some(j => j && buscados.includes(j)))?.id || null;
}

// Devuelve el JID (PN, LID o variante de México) con el que está guardado el nombre, o null
async function jidConNombre(sock, jid) {
  const candidatos = await U.jidsDeUsuario(sock, jid);
  if (jid && !jid.endsWith('@lid')) {
    const lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(jid).catch(() => null);
    if (lid) candidatos.push(lid);
    candidatos.push(...variantesMexico(jid));
  }
  return candidatos.find(j => nombres[U.userNum(j)]) || null;
}

// Busca el nombre probando también el alias PN/LID del usuario (en ambos sentidos) y variantes de México.
async function obtener(sock, jid) {
  const encontrado = await jidConNombre(sock, jid);
  return encontrado ? nombres[U.userNum(encontrado)] : null;
}

// Nombre guardado para alguno de esos identificadores, sin consultar nada más
const conocido = (...jids) => jids.map(j => nombres[U.userNum(j)]).find(Boolean) || null;

module.exports = { registrar, obtener, conocido, jidConNombre, variantesMexico, enGrupo };
