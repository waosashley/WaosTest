const U = require('./utils');

// Configuración por grupo: { [groupJid]: { bienvenida: { on, texto }, despedida: { on, texto } } }
const ARCHIVO = 'greetings.json';
const config = U.loadJSON(ARCHIVO, {});

const DEFAULTS = {
  bienvenida: '👋 Bienvenido/a {user} a {grupo}!',
  despedida: '👋 {user} salió del grupo.',
};

function obtener(groupJid, tipo) {
  return { on: false, texto: DEFAULTS[tipo], ...(config[groupJid]?.[tipo] || {}) };
}

function cambiar(groupJid, tipo, cambios) {
  config[groupJid] = { ...(config[groupJid] || {}), [tipo]: { ...obtener(groupJid, tipo), ...cambios } };
  U.saveJSON(ARCHIVO, config);
}

// Evento de Baileys: avisa al entrar o salir de un grupo con bienvenida/despedida activa
async function manejarEvento(sock, { id, participants, action }) {
  const tipo = action === 'add' ? 'bienvenida' : action === 'remove' ? 'despedida' : null;
  if (!tipo) return;
  const cfg = obtener(id, tipo);
  if (!cfg.on) return;
  const meta = await sock.groupMetadata(id).catch(() => null);
  for (const p of participants) {
    const jid = typeof p === 'string' ? p : p.id;
    if (!jid) continue;
    const texto = cfg.texto
      .replaceAll('{user}', `@${U.userNum(jid)}`)
      .replaceAll('{grupo}', meta?.subject || 'el grupo');
    await sock.sendMessage(id, { text: texto, mentions: [jid] }).catch(e => console.error('[GREETINGS]', e.message));
  }
}

// Comando !bienvenida / !despedida (solo admins): on, off, texto <mensaje>, ver
function comando(tipo) {
  const USO = `Uso: *!${tipo} on/off*, *!${tipo} texto <mensaje>* o *!${tipo} ver*.\nEn el mensaje: {user} (mención) y {grupo} (nombre del grupo).`;
  return async ({ groupJid, isAdmin, args, reply }) => {
    if (!isAdmin) return;
    const sub = (args[0] || '').toLowerCase();
    const resto = args.slice(1).join(' ').trim();
    if (sub === 'on' || sub === 'off') {
      cambiar(groupJid, tipo, { on: sub === 'on' });
      return reply({ text: `✅ ${tipo[0].toUpperCase() + tipo.slice(1)} ${sub === 'on' ? 'activada' : 'desactivada'}.` });
    }
    if (sub === 'texto') {
      if (!resto) return reply({ text: `Uso: !${tipo} texto <mensaje>` });
      cambiar(groupJid, tipo, { texto: resto });
      return reply({ text: '✅ Mensaje actualizado.' });
    }
    if (sub === 'ver') {
      const cfg = obtener(groupJid, tipo);
      return reply({ text: `${cfg.on ? 'ON' : 'OFF'}\n${cfg.texto}` });
    }
    return reply({ text: USO });
  };
}

module.exports = { obtener, cambiar, manejarEvento, comando, DEFAULTS };
