const E = require('../lib/economy');
const M = require('../lib/mercado');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';
const USO = 'Uso: *!empresa list* · *!empresa valor <clave>* · *!empresa add <clave>* · *!empresa quitar <clave>* (admins)';

module.exports = {
  name: 'empresa',
  public: true,
  aliases: ['empresas'],
  run: async ({ sock, groupJid, isAdmin, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    if (!sub || sub === 'list' || sub === 'lista') return reply({ text: M.listaGlobal() });
    if (sub === 'valor') {
      if (!E.activa(groupJid)) return reply({ text: APAGADA });
      const r = M.valorEmpresa(groupJid, args[1]);
      return reply({ text: r.error ? `❌ ${r.error}` : r.texto });
    }
    if (sub !== 'add' && sub !== 'quitar') return reply({ text: USO });
    if (!isAdmin) return reply({ text: '🔒 Solo los admins pueden cambiar las empresas del grupo.' });
    if (!E.activa(groupJid)) return reply({ text: APAGADA });

    const clave = M.claveDe(args[1]);
    if (!clave) return reply({ text: `❌ No existe esa empresa. ${USO}` });
    if (sub === 'add') {
      const meta = await sock.groupMetadata(groupJid).catch(() => null);
      const miembros = meta?.participants?.length || 0;
      const anadida = M.activar(groupJid, clave, miembros);
      if (!miembros && !anadida) return reply({ text: '❌ No pude leer los integrantes del grupo. Inténtalo de nuevo.' });
      return reply({ text: anadida ? `✅ Empresa *${clave}* añadida al mercado de este grupo.` : 'ℹ️ Esa empresa ya está en este grupo.' });
    }
    const quitada = M.desactivar(groupJid, clave);
    return reply({ text: quitada ? `🗑️ Empresa *${clave}* quitada del mercado de este grupo.` : 'ℹ️ Esa empresa no estaba en este grupo.' });
  },
};
