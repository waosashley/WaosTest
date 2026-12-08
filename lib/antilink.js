const U = require('./utils');

// Estado por grupo: { [groupJid]: { enabled: boolean, allowed: [número] } }. Apagado por defecto.
const grupos = U.loadJSON('antilink.json', {});

const REGEX_LINK = /(https?:\/\/|www\.|chat\.whatsapp\.com\/)\S+|\b[\w-]+\.(com|net|org|io|me|gg|ly|co|tv|link|xyz)(\/\S*)?\b/i;

function estado(groupJid) {
  return grupos[groupJid] || { enabled: false, allowed: [] };
}

function guardar(groupJid, cambios) {
  grupos[groupJid] = { ...estado(groupJid), ...cambios };
  U.saveJSON('antilink.json', grupos);
}

function tieneLink(texto) {
  return REGEX_LINK.test(texto || '');
}

function estaPermitido(groupJid, ...jids) {
  const numeros = estado(groupJid).allowed;
  return jids.some(j => j && numeros.includes(U.userNum(j)));
}

function permitir(groupJid, numeros) {
  const actual = estado(groupJid).allowed;
  guardar(groupJid, { allowed: [...new Set([...actual, ...numeros])] });
}

function quitar(groupJid, numeros) {
  guardar(groupJid, { allowed: estado(groupJid).allowed.filter(n => !numeros.includes(n)) });
}

module.exports = { estado, guardar, tieneLink, estaPermitido, permitir, quitar };
