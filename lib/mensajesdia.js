const U = require('./utils');

// Contador de mensajes por grupo para el día actual (hora del servidor). Se guarda en disco cada minuto.
const ARCHIVO = 'mensajesDia.json';
let datos = U.loadJSON(ARCHIVO, {});   // { [groupJid]: { dia: 'YYYY-MM-DD', total: n } }
let sucio = false;

const diaActual = () => new Date().toLocaleDateString('en-CA');

function registrar(groupJid) {
  const dia = diaActual();
  const g = datos[groupJid];
  datos[groupJid] = g && g.dia === dia ? { dia, total: g.total + 1 } : { dia, total: 1 };
  sucio = true;
}

function hoy(groupJid) {
  const g = datos[groupJid];
  return g && g.dia === diaActual() ? g.total : 0;
}

setInterval(() => {
  if (!sucio) return;
  try {
    U.saveJSON(ARCHIVO, datos);
    sucio = false;
  } catch (e) {
    console.error('[MENSAJES-DIA]', e.message);
  }
}, 60 * 1000).unref();

module.exports = { registrar, hoy };
