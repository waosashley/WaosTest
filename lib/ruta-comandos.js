const esTsearchConBarra = texto => typeof texto === 'string' && /^\/tsearch(?:\s|$)/i.test(texto);

function partesComando(texto, prefijo) {
  if (esTsearchConBarra(texto)) prefijo = '/';
  if (typeof texto !== 'string' || !texto.startsWith(prefijo)) return null;
  const [nombre, ...args] = texto.slice(prefijo.length).trim().split(/\s+/);
  return nombre ? { command: nombre.toLowerCase(), args } : null;
}

function permiteComando(plugin, { isOwner, isAdmin, privadoPrincipal = false, subbot = false }) {
  if (privadoPrincipal) return !!(isOwner && plugin.privado);
  if (subbot && plugin.privado && !isOwner) return false;
  return !!(isOwner || isAdmin || plugin.public || (subbot && plugin.subbotPublic));
}

function colaPorChat(procesar, error) {
  const pendientes = new Map();
  return ({ messages, type }) => {
    if (type !== 'notify') return Promise.resolve();
    return Promise.all((messages || []).filter(msg => msg?.key?.remoteJid && msg.message).map(msg => {
      const chat = msg.key.remoteJid;
      const tarea = (pendientes.get(chat) || Promise.resolve())
        .then(() => procesar(msg))
        .catch(error)
        .finally(() => { if (pendientes.get(chat) === tarea) pendientes.delete(chat); });
      pendientes.set(chat, tarea);
      return tarea;
    }));
  };
}

module.exports = { partesComando, permiteComando, colaPorChat, esTsearchConBarra };
