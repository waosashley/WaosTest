const E = require('../lib/economy');
const M = require('../lib/mercado');
const U = require('../lib/utils');

const USO = 'Uso: *!empresa list* · *!empresa info <clave>* · *!empresa add <clave>* (ej: !empresa add PClub; admins) · *!empresa quitar* (este grupo deja de cotizar; admins)';

module.exports = {
  name: 'empresa',
  public: true,
  aliases: ['empresas'],
  run: async ({ sock, groupJid, senderJid, senderPn, isAdmin, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'forcedelete') {
      if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede borrar empresas a la fuerza.' });
      const r = M.forzarBorrado(args.slice(1).join(' '));
      if (r.error) return reply({ text: `❌ ${r.error}` });
      return reply({ text: `🗑️ Empresa *${r.nombre}* eliminada a la fuerza. Se devolvieron ${r.devueltas} monedas a ${r.personas} persona(s) por sus acciones.` });
    }

    // Registrar o dar de baja el grupo funciona aunque la economía esté apagada
    if (sub === 'add' || sub === 'registrar') {
      if (!isAdmin) return reply({ text: '🔒 Solo los admins pueden registrar el grupo como empresa.' });
      const r = await M.registrar(sock, groupJid, args.slice(1).join(' '));
      if (r.error) return reply({ text: `❌ ${r.error}` });
      if (r.nueva) return reply({ text: `🏢 *${r.nombre}* (clave \`${r.clave}\`) ya es una empresa. Su precio sube o baja con los integrantes y la actividad del grupo.` });
      if (r.reactivada) return reply({ text: `✅ *${r.nombre}* vuelve a cotizar.` });
      return reply({ text: `ℹ️ Este grupo ya es la empresa *${r.nombre}*.` });
    }
    if (sub === 'quitar') {
      if (!isAdmin) return reply({ text: '🔒 Solo los admins pueden cambiar la empresa del grupo.' });
      const nombre = M.desregistrar(groupJid);
      return reply({ text: nombre ? `🗑️ *${nombre}* dejó de cotizar. Sus acciones siguen siendo vendibles.` : 'ℹ️ Este grupo no cotiza como empresa.' });
    }

    if (!E.activa(groupJid)) return;
    if (!sub || sub === 'list' || sub === 'lista') return reply({ text: M.listaGlobal() });
    if (sub === 'valor' || sub === 'info') {
      const r = M.valorEmpresa(groupJid, args[1]);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      const foto = await sock.profilePictureUrl(r.grupoJid, 'image').catch(() => null);
      if (foto) return reply({ image: { url: foto }, caption: r.texto, mentions: r.mentions });
      return reply({ text: r.texto, mentions: r.mentions });
    }
    return reply({ text: USO });
  },
};
