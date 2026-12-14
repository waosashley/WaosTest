const U = require('../lib/utils');

const ROLES = ['owner', 'vip'];

// La dueña principal ejecuta un comando como si fuera owner o VIP (ej: !profile vip say hola).
module.exports = {
  name: 'profile',
  privado: true,
  run: async (ctx) => {
    const { senderJid, senderPn, args, plugins, reply } = ctx;
    if (!U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar esto.' });

    const rol = (args[0] || '').toLowerCase();
    const nombre = (args[1] || '').toLowerCase().replace(/^!/, '');
    if (!ROLES.includes(rol) || !nombre) return reply({ text: 'Uso: *!profile owner|vip <comando>* (ej: !profile vip say hola)' });
    const plugin = plugins.get(nombre);
    if (!plugin || nombre === 'profile') return reply({ text: `❌ No existe el comando ${nombre}.` });

    const resto = args.slice(2);
    U.simularRol(rol, senderJid, senderPn);
    try {
      await plugin.run({ ...ctx, args: resto, command: nombre, commandText: `!${nombre} ${resto.join(' ')}`.trim() });
    } finally {
      U.quitarSimulacion(senderJid, senderPn);
    }
  },
};
