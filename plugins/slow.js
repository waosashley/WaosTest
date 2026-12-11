const V = require('../lib/velocidad');

module.exports = {
  name: 'slow',
  public: true,
  run: async ({ sock, msg, groupJid, args, reply }) =>
    V.ejecutar({ sock, msg, groupJid, args, reply, sentido: 'lento', comando: 'slow' }),
};
