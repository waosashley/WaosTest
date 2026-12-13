const E = require('../lib/economy');
const M = require('../lib/mercado');
const U = require('../lib/utils');

const onOff = texto => {
  const v = (texto || '').toLowerCase();
  return v === 'on' ? true : v === 'off' ? false : null;
};

module.exports = {
  name: 'mercado',
  public: true,
  aliases: ['bolsa'],
  run: async ({ sock, groupJid, senderJid, senderPn, isOwner, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'forcedelete') {
      if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede borrar empresas a la fuerza.' });
      const r = M.forzarBorrado(args.slice(1).join(' '));
      if (r.error) return reply({ text: `❌ ${r.error}` });
      return reply({ text: `🗑️ Empresa *${r.nombre}* eliminada a la fuerza. Se devolvieron ${r.devueltas} monedas a ${r.personas} persona(s) por sus acciones.` });
    }
    if (sub === 'realadd') {
      if (!U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede añadir acciones reales.' });
      const [, clave, simbolo] = args;
      const r = await M.registrarReal(clave, simbolo);
      if (r.error) return reply({ text: `❌ ${r.error}` });
      return reply({ text: `📈 Acción real *${r.nombre}* (\`${r.clave}\`, ${r.simbolo}) añadida. Precio actual: ${r.precio} monedas. Se actualiza cada 30 min.` });
    }
    if (sub === 'test') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner puede usar el modo test del mercado.' });
      const on = onOff(args[1]);
      if (on === null) return reply({ text: 'Uso: *!mercado test on/off*' });
      M.setModoTest(senderJid, on);
      return reply({ text: on
        ? '🧪 Modo test del mercado activado: la owner no tiene esperas al vender ni transferir.'
        : '✅ Modo test del mercado desactivado.' });
    }
    if (!E.activa(groupJid)) return;
    if ((args[0] || '').toLowerCase() === 'tutorial') return reply({ text: M.tutorial() });
    await M.refrescarMiembros(sock, groupJid);
    return reply({ text: M.resumenGrupo(groupJid) });
  },
};
