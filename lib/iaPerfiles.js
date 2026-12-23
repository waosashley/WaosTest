const U = require('./utils');

// Perfiles de prompt globales para !ia: { perfiles: { [nombre]: texto }, seleccionado: nombre | null }
const ARCHIVO = 'iaPerfiles.json';
const ARCHIVO_CHATS = 'iaChats.json';
const MAX_PERFIL = 6000;
const MAX_CHAT = 30000;
const NOMBRE_VALIDO = /^[\p{L}\p{N}_-]{1,30}$/u;
const RESERVADOS = ['off', 'none', 'stop', 'list', 'add', 'del', 'sel', 'extend', 'disable', 'history', 'help'];

const estado = U.loadJSON(ARCHIVO, { perfiles: {}, seleccionado: null });
const chats = new Map(Object.entries(U.loadJSON(ARCHIVO_CHATS, {})));
const sesiones = new Map(); // clave groupJid|senderJid -> { nombre, nuevo, texto }

const clave = nombre => String(nombre).toLowerCase();
const guardar = () => U.saveJSON(ARCHIVO, estado);
const guardarChats = () => U.saveJSON(ARCHIVO_CHATS, Object.fromEntries(chats));

function chatDe(grupo) {
  return chats.get(grupo);
}

function cambiarChat(grupo, modo) {
  if (modo) chats.set(grupo, { modo, turnos: [] });
  else chats.delete(grupo);
  guardarChats();
}

function guardarTurno(grupo, chat, autor, pregunta, respuesta) {
  if (chat?.modo !== 'temporal' || chatDe(grupo) !== chat) return;
  const turno = { autor: autor.slice(0, 100), pregunta: pregunta.slice(0, 1000), respuesta: respuesta.slice(0, 4000) };
  chat.turnos.push(turno);
  while (JSON.stringify(chat.turnos).length > MAX_CHAT) chat.turnos.shift();
  guardarChats();
}

function nombreValido(nombre) {
  return NOMBRE_VALIDO.test(nombre) && !RESERVADOS.includes(nombre.toLowerCase());
}

function obtener(nombre) {
  return estado.perfiles[clave(nombre)] ?? null;
}

function listar() {
  return Object.entries(estado.perfiles).map(([nombre, texto]) => ({ nombre, caracteres: texto.length, seleccionado: estado.seleccionado === nombre }));
}

function seleccionado() {
  return estado.seleccionado ? obtener(estado.seleccionado) : null;
}

function nombreSeleccionado() {
  return estado.seleccionado;
}

function seleccionar(nombre) {
  estado.seleccionado = nombre ? clave(nombre) : null;
  guardar();
}

function eliminar(nombre) {
  const k = clave(nombre);
  delete estado.perfiles[k];
  if (estado.seleccionado === k) estado.seleccionado = null;
  guardar();
}

// Empieza a recolectar texto para un perfil; con extend, el texto nuevo se añade al existente
function iniciarSesion(groupJid, senderJid, nombre, extender) {
  sesiones.set(`${groupJid}|${senderJid}`, { nombre: clave(nombre), texto: extender ? estado.perfiles[clave(nombre)] : '' });
}

function sesionActiva(groupJid, senderJid) {
  return sesiones.get(`${groupJid}|${senderJid}`) || null;
}

// Añade texto a la sesión del emisor. Devuelve { limite } si se alcanzó MAX_PERFIL, o null si no había sesión
function anadirTexto(groupJid, senderJid, texto) {
  const s = sesionActiva(groupJid, senderJid);
  if (!s) return null;
  const separador = s.texto ? '\n' : '';
  const disponible = MAX_PERFIL - s.texto.length - separador.length;
  const trozo = texto.slice(0, Math.max(0, disponible));
  s.texto += separador + trozo;
  return { limite: texto.length > trozo.length, caracteres: s.texto.length };
}

// Cierra la sesión y guarda el texto acumulado en el perfil (si no hay texto, no guarda nada)
function terminarSesion(groupJid, senderJid) {
  const s = sesionActiva(groupJid, senderJid);
  if (!s) return null;
  sesiones.delete(`${groupJid}|${senderJid}`);
  if (s.texto) {
    estado.perfiles[s.nombre] = s.texto;
    guardar();
  }
  return { nombre: s.nombre, caracteres: s.texto.length };
}

module.exports = {
  MAX_PERFIL, nombreValido, obtener, listar, seleccionado, nombreSeleccionado, seleccionar, eliminar,
  iniciarSesion, sesionActiva, anadirTexto, terminarSesion, chatDe, cambiarChat, guardarTurno,
};
