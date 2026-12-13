const U = require('./utils');

// Respuestas automáticas por grupo: { [groupJid]: [{ palabra, respuesta }] }
const ARCHIVO = 'autoreply.json';
const config = U.loadJSON(ARCHIVO, {});

const clave = (t) => U.normalizeText(t).trim();

function listar(groupJid) {
  return config[groupJid] || [];
}

function agregar(groupJid, palabra, respuesta, mentions = []) {
  const lista = listar(groupJid).filter(r => clave(r.palabra) !== clave(palabra));
  config[groupJid] = [...lista, { palabra, respuesta, mentions }];
  U.saveJSON(ARCHIVO, config);
}

function quitar(groupJid, palabra) {
  const lista = listar(groupJid);
  const restantes = lista.filter(r => clave(r.palabra) !== clave(palabra));
  if (restantes.length === lista.length) return false;
  config[groupJid] = restantes;
  U.saveJSON(ARCHIVO, config);
  return true;
}

// Las menciones (@521234…) se ignoran al buscar palabras para que sus números no interfieran
const MENCION_TEXTO = /@\d+/g;

// Solo letras y números cuentan como palabra; emojis o signos solos no pueden activar una regla
const soloPalabra = (t) => clave(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const esPalabraValida = (palabra) => soloPalabra(palabra) !== '';

// Palabra completa dentro del texto (sin importar mayúsculas ni tildes)
function coincide(texto, palabra) {
  const p = soloPalabra(palabra);
  if (!p) return false;
  const t = ` ${clave(texto).replace(MENCION_TEXTO, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  return t.includes(` ${p} `);
}

// Una regla "@número" se activa cuando ese usuario es mencionado en el mensaje
function coincideRegla(regla, texto, mencionados) {
  if (/^@\d+$/.test(regla.palabra)) return mencionados.has(regla.palabra.slice(1));
  return coincide(texto, regla.palabra);
}

// Si el texto contiene una palabra configurada en el grupo, responde citando el mensaje
async function responder(sock, msg, groupJid, texto) {
  const mencionados = new Set((msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || []).map(U.userNum));
  const entrada = listar(groupJid).find(r => coincideRegla(r, texto, mencionados));
  if (!entrada) return false;
  const mentions = entrada.mentions?.length ? entrada.mentions : undefined;
  await sock.sendMessage(groupJid, { text: entrada.respuesta, mentions }, { quoted: msg });
  return true;
}

module.exports = { listar, agregar, quitar, responder, esPalabraValida };
