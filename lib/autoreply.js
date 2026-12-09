const U = require('./utils');

// Respuestas automáticas por grupo: { [groupJid]: [{ palabra, respuesta }] }
const ARCHIVO = 'autoreply.json';
const config = U.loadJSON(ARCHIVO, {});

const clave = (t) => U.normalizeText(t).trim();

function listar(groupJid) {
  return config[groupJid] || [];
}

function agregar(groupJid, palabra, respuesta) {
  const lista = listar(groupJid).filter(r => clave(r.palabra) !== clave(palabra));
  config[groupJid] = [...lista, { palabra, respuesta }];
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

// Palabra completa dentro del texto (sin importar mayúsculas ni tildes)
function coincide(texto, palabra) {
  const t = ` ${clave(texto).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  return t.includes(` ${clave(palabra).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `);
}

// Si el texto contiene una palabra configurada en el grupo, responde citando el mensaje
async function responder(sock, msg, groupJid, texto) {
  const entrada = listar(groupJid).find(r => coincide(texto, r.palabra));
  if (!entrada) return false;
  await sock.sendMessage(groupJid, { text: entrada.respuesta }, { quoted: msg });
  return true;
}

module.exports = { listar, agregar, quitar, responder };
