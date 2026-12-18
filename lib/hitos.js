const U = require('./utils');

// Configuración por grupo: { [groupJid]: { paso: número, siguiente: número } }
// "siguiente" es el próximo hito a anunciar; se reajusta al activar y al cruzarlo.
const ARCHIVO = 'hitos.json';
const config = U.loadJSON(ARCHIVO, {});

const PASO_DEFECTO = 100;

function guardar() {
  U.saveJSON(ARCHIVO, config);
}

// Primer múltiplo de `paso` estrictamente mayor que `cantidad`
const siguienteHito = (cantidad, paso) => (Math.floor(cantidad / paso) + 1) * paso;

// Evento de Baileys: cuando entran miembros, anuncia si se ha cruzado el siguiente hito
async function manejarEvento(sock, { id, action }) {
  const cfg = config[id];
  if (!cfg || action !== 'add') return;
  const meta = await sock.groupMetadata(id).catch(() => null);
  if (!meta) return;
  const cantidad = meta.participants.length;
  if (cantidad < cfg.siguiente) return;

  const alcanzado = Math.floor(cantidad / cfg.paso) * cfg.paso;
  cfg.siguiente = siguienteHito(cantidad, cfg.paso);
  guardar();
  await sock.sendMessage(id, { text: `🎉 ¡Llegamos a ${alcanzado} miembros en ${meta.subject}! Gracias por estar aquí.` })
    .catch(e => console.error('[HITOS]', e.message));
}

// Comando !hitos (admins): on [paso], off, ver
async function comando({ sock, groupJid, isAdmin, args, reply }) {
  if (!isAdmin) return;
  const sub = (args[0] || '').toLowerCase();
  if (sub === 'on') {
    const paso = args[1] ? parseInt(args[1], 10) : PASO_DEFECTO;
    if (!Number.isInteger(paso) || paso < 1) return reply({ text: 'El paso debe ser un número entero mayor que 0.' });
    const meta = await sock.groupMetadata(groupJid).catch(() => null);
    const cantidad = meta?.participants.length || 0;
    config[groupJid] = { paso, siguiente: siguienteHito(cantidad, paso) };
    guardar();
    return reply({ text: `✅ Hitos de miembros activados: avisaré cada ${paso}. Próximo hito: ${config[groupJid].siguiente}.` });
  }
  if (sub === 'off') {
    delete config[groupJid];
    guardar();
    return reply({ text: '✅ Hitos de miembros desactivados.' });
  }
  if (sub === 'ver') {
    const cfg = config[groupJid];
    return reply({ text: cfg ? `Hitos: ON (cada ${cfg.paso}). Próximo: ${cfg.siguiente}.` : 'Hitos: OFF' });
  }
  return reply({ text: 'Uso: *!hitos on [paso]*, *!hitos off* o *!hitos ver*. Ej.: !hitos on 50' });
}

module.exports = { manejarEvento, comando };
