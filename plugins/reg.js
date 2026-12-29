const Only = require('../lib/only');

module.exports = {
  name: 'reg',
  run: async ({ groupJid, isOwner, args, reply, abierto }) => {
    if (!isOwner && !abierto) return;
    if (args.length !== 1) return reply({ text: '⚠️ Uso: *!reg <nombre>* (una sola palabra). Ej: *!reg pclub*' });
    const r = Only.registrarGrupo(groupJid, args[0]);
    if (!r.ok) return reply({ text: `⚠️ ${r.error}` });
    return reply({ text: `✅ Grupo registrado como *${args[0]}*. Mira la lista con *!listonly*.` });
  },
};
