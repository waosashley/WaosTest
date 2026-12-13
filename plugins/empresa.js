const E = require('../lib/economy');
const M = require('../lib/mercado');

const USO = 'Uso: *!empresa list* · *!empresa info <clave>* · *!empresa add <nombre>* (lista global; la crea si no existe) · *!empresa quitar <clave>* (solo este grupo, admins)';

module.exports = {
  name: 'empresa',
  public: true,
  aliases: ['empresas'],
  run: async ({ sock, groupJid, isAdmin, args, reply }) => {
    if (!E.activa(groupJid)) return;
    const sub = (args[0] || '').toLowerCase();
    if (!sub || sub === 'list' || sub === 'lista') return reply({ text: M.listaGlobal() });
    if (sub === 'valor' || sub === 'info') {
      await M.refrescarMiembros(sock, groupJid);
      const r = M.valorEmpresa(groupJid, args[1]);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      if (r.imagen) return reply({ image: r.imagen, caption: r.texto, mentions: r.mentions });
      return reply({ text: r.texto, mentions: r.mentions });
    }
    if (sub !== 'add' && sub !== 'quitar') return reply({ text: USO });
    if (!isAdmin) return reply({ text: '🔒 Solo los admins pueden cambiar las empresas.' });

    if (sub === 'add') {
      const texto = args.slice(1).join(' ');
      const existente = M.claveDe(texto);
      if (!existente) {
        const nueva = M.crearEmpresa(texto);
        if (nueva.error) return reply({ text: `❌ ${nueva.error}` });
        return reply({ text: `🆕 Empresa *${nueva.empresa.nombre}* (\`${nueva.clave}\`) añadida a la lista global. Cotiza en los grupos con economía activa.` });
      }
      await M.refrescarMiembros(sock, groupJid);
      const reactivada = M.activar(groupJid, existente);
      return reply({ text: reactivada
        ? `✅ *${existente}* cotiza en este grupo.`
        : `ℹ️ *${existente}* ya está en la lista global.` });
    }

    const clave = M.claveDe(args.slice(1).join(' '));
    if (!clave) return reply({ text: `❌ No existe esa empresa. ${USO}` });
    const quitada = M.desactivar(groupJid, clave);
    return reply({ text: quitada ? `🗑️ *${clave}* ya no cotiza en este grupo (sigue en la lista global).` : 'ℹ️ Esa empresa no cotizaba en este grupo.' });
  },
};
