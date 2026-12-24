const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const U = require('./utils');

const ARCHIVO = 'botMutes.json';
let usuarios = U.loadJSON(ARCHIVO, []).map(entrada => Array.isArray(entrada)
  ? { jids: entrada, hasta: null }
  : entrada);

const vigente = (usuario, ahora) => usuario.hasta == null || usuario.hasta > ahora;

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

function mutear(jids, ms = null) {
  const ahora = Date.now();
  const aliases = new Set(jids);
  const otros = [];
  for (const usuario of usuarios) {
    if (usuario.jids.some(jid => aliases.has(jid))) {
      for (const jid of usuario.jids) aliases.add(jid);
    } else if (vigente(usuario, ahora)) {
      otros.push(usuario);
    }
  }
  const siguiente = [...otros, { jids: [...aliases], hasta: ms == null ? null : ahora + ms }];
  U.saveJSON(ARCHIVO, siguiente);
  usuarios = siguiente;
}

function desmutear(jids) {
  const ahora = Date.now();
  const restante = usuarios.filter(usuario => vigente(usuario, ahora));
  const siguiente = restante.filter(usuario => !usuario.jids.some(jid => jids.includes(jid)));
  if (siguiente.length === restante.length) return false;
  U.saveJSON(ARCHIVO, siguiente);
  usuarios = siguiente;
  return true;
}

function silenciado(...jids) {
  if (!usuarios.length) return false;
  const ahora = Date.now();
  const ids = jids.map(normalizar).filter(Boolean);
  for (const usuario of usuarios) {
    if (vigente(usuario, ahora) && usuario.jids.some(jid => ids.includes(jid))) {
      return !U.isBotOwner(...ids, ...usuario.jids);
    }
  }
  return false;
}

function ignorarMensaje(msg) {
  const key = msg?.key;
  if (!key || key.fromMe) return false;
  return silenciado(key.participant, key.participantAlt, key.remoteJid, key.remoteJidAlt);
}

module.exports = { resolver, mutear, desmutear, silenciado, ignorarMensaje };
