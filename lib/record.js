// Grabaciones activas por grupo: { [groupJid]: { inicio: Date, lineas: [string] } }
const grabaciones = new Map();
const LIMITE_LINEAS = 20000;

const TIPOS_MEDIA = {
  imageMessage: 'imagen', videoMessage: 'video', audioMessage: 'audio', stickerMessage: 'sticker',
  documentMessage: 'documento', contactMessage: 'contacto', locationMessage: 'ubicación',
  pollCreationMessage: 'encuesta', reactionMessage: 'reacción',
};

function iniciar(groupJid) {
  if (grabaciones.has(groupJid)) return false;
  grabaciones.set(groupJid, { inicio: new Date(), lineas: [] });
  return true;
}

// Devuelve { inicio, lineas } y termina la grabación, o null si no había ninguna
function detener(groupJid) {
  const sesion = grabaciones.get(groupJid);
  grabaciones.delete(groupJid);
  return sesion || null;
}

function activa(groupJid) {
  return grabaciones.has(groupJid);
}

function descripcion(msg, text) {
  if (text) return text;
  const contenido = msg.message || {};
  const tipo = Object.keys(contenido).find(k => TIPOS_MEDIA[k]);
  if (!tipo) return '';
  const caption = contenido[tipo]?.caption;
  return `[${TIPOS_MEDIA[tipo]}]${caption ? ' ' + caption : ''}`;
}

// Añade una línea por cada mensaje del grupo mientras haya una grabación activa
function registrar(msg, groupJid, text, autorPorDefecto = '') {
  const sesion = grabaciones.get(groupJid);
  if (!sesion || sesion.lineas.length >= LIMITE_LINEAS) return;
  const cuerpo = descripcion(msg, text).replace(/\s*\n\s*/g, ' ⏎ ');
  const autor = msg.key.participant || msg.key.participantAlt || autorPorDefecto || msg.key.remoteJid || '';
  const nombre = msg.pushName || '';
  const fecha = new Date(msg.messageTimestamp ? Number(msg.messageTimestamp) * 1000 : Date.now()).toISOString();
  sesion.lineas.push(`[${fecha}] ${nombre} (${autor.split('@')[0].split(':')[0]}): ${cuerpo}`);
}

module.exports = { iniciar, detener, activa, registrar, LIMITE_LINEAS };
