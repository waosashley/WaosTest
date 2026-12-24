const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const U = require('./utils');

const ARCHIVO = 'botMutes.json';
let usuarios = U.loadJSON(ARCHIVO, []);

function normalizar(jid) {
  if (typeof jid !== 'string') return '';
  const normal = jidNormalizedUser(jid)
    .replace(/@hosted$/, '@s.whatsapp.net').replace(/@hosted\.lid$/, '@lid');
  return /^\d+@(?:lid|s\.whatsapp\.net)$/.test(normal) ? normal : '';
}

async function resolver(sock, jid) {
  const original = normalizar(jid);
  if (!original) return [];
  const mapeo = sock?.signalRepository?.lidMapping;
  const alterno = original.endsWith('@lid')
    ? await mapeo?.getPNForLID?.(original).catch(() => null)
    : await mapeo?.getLIDForPN?.(original).catch(() => null);
  return [...new Set([original, normalizar(alterno)].filter(Boolean))];
}

function mutear(jids) {
  const aliases = new Set(jids);
  const otros = [];
  for (const usuario of usuarios) {
    if (usuario.some(jid => aliases.has(jid))) {
      for (const jid of usuario) aliases.add(jid);
    } else {
      otros.push(usuario);
    }
  }
  const siguiente = [...otros, [...aliases]];
  U.saveJSON(ARCHIVO, siguiente);
  usuarios = siguiente;
}

function desmutear(jids) {
  const siguiente = usuarios.filter(usuario => !usuario.some(jid => jids.includes(jid)));
  if (siguiente.length === usuarios.length) return false;
  U.saveJSON(ARCHIVO, siguiente);
  usuarios = siguiente;
  return true;
}

function silenciado(...jids) {
  if (!usuarios.length) return false;
  const ids = jids.map(normalizar).filter(Boolean);
  for (const usuario of usuarios) {
    if (usuario.some(jid => ids.includes(jid))) return !U.isBotOwner(...ids, ...usuario);
  }
  return false;
}

function ignorarMensaje(msg) {
  const key = msg?.key;
  if (!key || key.fromMe) return false;
  return silenciado(key.participant, key.participantAlt, key.remoteJid, key.remoteJidAlt);
}

module.exports = { resolver, mutear, desmutear, silenciado, ignorarMensaje };
