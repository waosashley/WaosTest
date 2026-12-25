const CADUCIDAD_MS = 5 * 60 * 1000;

// Caché en memoria de los metadatos de grupo de un socket. Se crea una por socket: al reconectar se empieza de cero.
function crearCacheGrupos(caducidadMs = CADUCIDAD_MS) {
  const entradas = new Map();   // groupJid -> { meta, caduca }
  const pendientes = new Map(); // groupJid -> petición en curso, compartida por las consultas simultáneas
  let consultar = null;

  function obtener(groupJid) {
    const entrada = entradas.get(groupJid);
    if (entrada && entrada.caduca > Date.now()) return Promise.resolve(entrada.meta);
    if (pendientes.has(groupJid)) return pendientes.get(groupJid);
    const peticion = (async () => {
      try {
        const meta = await consultar(groupJid);
        // Si el grupo se invalidó mientras tanto, la respuesta puede ser vieja: no se guarda
        if (meta && pendientes.get(groupJid) === peticion) entradas.set(groupJid, { meta, caduca: Date.now() + caducidadMs });
        return meta;
      } finally {
        if (pendientes.get(groupJid) === peticion) pendientes.delete(groupJid);
      }
    })();
    pendientes.set(groupJid, peticion);
    return peticion;
  }

  function invalidar(groupJid) {
    entradas.delete(groupJid);
    pendientes.delete(groupJid);
  }

  function limpiar() {
    entradas.clear();
    pendientes.clear();
  }

  // Para makeWASocket: Baileys la usa al enviar a grupos (los estados no tienen metadatos)
  const cachedGroupMetadata = async jid => (jid?.endsWith('@g.us') ? obtener(jid) : undefined);

  // Hace que sock.groupMetadata lea de la caché y la invalida con cada cambio del grupo
  function instalar(sock) {
    consultar = sock.groupMetadata.bind(sock);
    sock.groupMetadata = obtener;
    // Pregunta siempre a WhatsApp: para comprobar permisos antes de actuar
    sock.groupMetadataFresca = groupJid => { invalidar(groupJid); return obtener(groupJid); };
    const actualizar = sock.groupParticipantsUpdate.bind(sock);
    sock.groupParticipantsUpdate = async (groupJid, participants, action) => {
      try { return await actualizar(groupJid, participants, action); }
      finally { invalidar(groupJid); }
    };
    sock.ev.on('groups.update', grupos => { for (const g of grupos || []) invalidar(g.id); });
    sock.ev.on('group-participants.update', ({ id }) => invalidar(id));
    // Sin conexión no llegan avisos de cambios: lo guardado deja de ser fiable
    sock.ev.on('connection.update', ({ connection }) => { if (connection === 'close') limpiar(); });
  }

  return { cachedGroupMetadata, instalar };
}

module.exports = { crearCacheGrupos, CADUCIDAD_MS };
