module.exports = {
  name: 'dado',
  public: true,
  run: async ({ args, reply }) => {
    const caras = args[0] ? Number(args[0]) : 6;
    if (!Number.isInteger(caras) || caras < 2 || caras > 1000) return reply({ text: 'Uso: !dado [caras] (2 a 1000, por defecto 6)' });
    return reply({ text: `🎲 Salió *${Math.floor(Math.random() * caras) + 1}* (d${caras})` });
  },
};
