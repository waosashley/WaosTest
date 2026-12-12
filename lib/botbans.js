const U = require('./utils');

// Baneos a nivel del bot (!banuser / !banchat). Los owners nunca quedan bloqueados.
const ARCHIVO = 'botBans.json';
const datos = U.loadJSON(ARCHIVO, { usuarios: [], chats: [] });

function guardar() {
  U.saveJSON(ARCHIVO, datos);
}

function banearUsuario(numeros) {
  datos.usuarios = [...new Set([...datos.usuarios, ...numeros])];
  guardar();
}

function desbanearUsuario(numeros) {
  datos.usuarios = datos.usuarios.filter(n => !numeros.includes(n));
  guardar();
}

function banearChat(groupJid) {
  if (!datos.chats.includes(groupJid)) datos.chats.push(groupJid);
  guardar();
}

function desbanearChat(groupJid) {
  datos.chats = datos.chats.filter(j => j !== groupJid);
  guardar();
}

function bloqueado(groupJid, ...jids) {
  if (datos.chats.includes(groupJid)) return true;
  return jids.some(j => j && datos.usuarios.includes(U.userNum(j)));
}

module.exports = { banearUsuario, desbanearUsuario, banearChat, desbanearChat, bloqueado, chats: () => datos.chats };
