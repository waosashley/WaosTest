const U = require('../lib/utils');
const Fish = require('../lib/fishaudio');

const NOMBRES = { free: '🆓 gratuito', auto: '🔁 automático (gratis y, si llega a su límite, de pago)', paid: '💳 de pago (gasta tu saldo)' };

// Solo la dueña principal. Elige el modelo gratuito, el de pago o el automático de Fish Audio.
module.exports = {
  name: 'fishaudio',
  privado: true,
  run: async ({ args, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    const modo = (args[0] || '').toLowerCase();
    if (Object.hasOwn(NOMBRES, modo)) {
      Fish.cambiarModo(modo);
      return reply({ text: `✅ Fish Audio en modo ${NOMBRES[modo]}.` });
    }
    return reply({ text: U.aPrefijo([
      `🐟 Fish Audio: modo ${NOMBRES[Fish.modoActual()]}`,
      `🔑 Clave: ${Fish.hayClave() ? 'configurada' : 'falta FISH_API_KEY en el servidor'}`,
      '',
      'Uso: *!fishaudio free*, *!fishaudio auto* o *!fishaudio paid*',
    ].join('\n')) });
  },
};
