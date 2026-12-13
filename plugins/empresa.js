const E = require('../lib/economy');
const M = require('../lib/mercado');

const USO = 'Uso: *!empresa list* · *!empresa info <clave>* · *!empresa add <clave o nombre>* (la crea si no existe) · *!empresa quitar <clave>* (admins)';

module.exports = {
  name: 'empresa',
  public: true,
  aliases: ['empresas'],
  run: async ({ sock, groupJid, isAdmin, args, reply }) => {
    if (!E.activa(groupJid)) return;
    const sub = (args[0] || '').toLowerCase();
    if (!sub || sub === 'list' || sub === 'lista') return reply({ text: M.listaGlobal() });
    if (sub === 'valor' || sub === 'info') {
      const r = M.valorEmpresa(groupJid, args[1]);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      if (r.imagen) return reply({ image: r.imagen, caption: r.texto, mentions: r.mentions });
      return reply({ text: r.texto, mentions: r.mentions });
    }
    if (sub !== 'add' && sub !== 'quitar') return reply({ text: USO });
    if (!isAdmin) return reply({ text: '🔒 Solo los admins pueden cambiar las empresas del grupo.' });
    if (!E.activa(groupJid)) return;

    let clave = M.claveDe(args.slice(1).join(' '));
    if (!clave && sub === 'add') {
      const nueva = M.crearEmpresa(args.slice(1).join(' '));
      if (nueva.error) return reply({ text: `❌ ${nueva.error}` });
      clave = nueva.clave;
    }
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
