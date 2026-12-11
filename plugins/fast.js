const V = require('../lib/velocidad');

module.exports = {
  name: 'fast',
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) =>
    V.ejecutar({ sock, msg, groupJid, args, reply, sentido: 'rapido', comando: 'fast' }),
};
