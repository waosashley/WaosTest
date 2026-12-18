const U = require('../lib/utils');
const BanBot = require('../lib/banbot');
const Mutes = require('../lib/mutes');
const Nombres = require('../lib/nombres');

// !banbot (grupo, admins) y !banbotc (comunidad, solo owners). Uso: !banbot @usuario [tiempo] | list | unban @usuario
function crear(name, aComunidad) {
  return {
    name,
    run: async ({ sock, groupJid, senderJid, senderPn, args, getTarget, reply }) => {
      if (aComunidad && !U.isBotOwner(senderJid, senderPn)) {
        return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
      }
      const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
      if (aComunidad && !comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });

      const sub = (args[0] || '').toLowerCase();
      if (sub === 'list') {
        const lista = BanBot.listar(groupJid, comunidad);
        if (!lista.length) return reply({ text: 'No hay usuarios baneados del bot aquí.' });
        const lineas = lista.map((b, i) =>
          `${i + 1}. ${b.nombre}${b.comunidad ? ' (comunidad)' : ''} · ${Mutes.formatoRestante(b.restanteMs)}`);
        return reply({ text: `🚫 *Baneados del bot*\n\n${lineas.join('\n')}` });
      }

      const target = getTarget();
      if (!target) return reply({ text: `Uso: !${name} @usuario [tiempo] | !${name} list | !${name} unban @usuario` });
      const jids = await U.jidsDeUsuario(sock, target);
      const nums = jids.map(U.userNum);
      const ambito = aComunidad ? comunidad : groupJid;

      if (sub === 'unban') {
        const quitado = BanBot.desbanear(ambito, nums);
        if (!quitado) return reply({ text: `ℹ️ @${U.userNum(target)} no tiene baneo del bot${aComunidad ? ' de comunidad' : ' en este grupo'}.`, mentions: [target] });
        return reply({ text: `✅ @${U.userNum(target)} ya puede usar el bot.`, mentions: [target] });
      }

      if (target === senderJid) return;
      if (U.isBotOwner(...jids)) return reply({ text: 'No puedo banear a la dueña del bot.' });
      if (!U.esPrincipalReal(senderJid, senderPn) && await U.isSenderAdmin(sock, groupJid, target)) {
        return reply({ text: 'No puedo banear a un administrador.' });
      }
      const durToken = args.find(a => /^\d+[smhd]$/i.test(a));
      const ms = durToken ? Mutes.parseDuracion(durToken) : null;
      const nombre = await Nombres.obtener(sock, target).catch(() => null) || U.userNum(target);
      BanBot.banear(ambito, nums, nombre, ms);
      const duracion = ms == null ? '' : ` por ${Mutes.formatoRestante(ms)}`;
      const alcance = aComunidad ? 'en toda la comunidad' : 'en este grupo';
      return reply({ text: `🚫 @${U.userNum(target)} no podrá usar el bot ${alcance}${duracion}. Sus comandos serán ignorados.`, mentions: [target] });
    },
  };
}

module.exports = [crear('banbot', false), crear('banbotc', true)];
