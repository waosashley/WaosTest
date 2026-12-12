const LEER_MAS = String.fromCharCode(8206).repeat(4001);

module.exports = {
  name: 'spoiler',
  aliases: ['hidetext', 'readmore', 'selengkapnya'],
  public: true,
  run: async ({ args, reply }) => {
    const [izquierda = '', derecha = ''] = args.join(' ').split('|');
    if (!izquierda.trim() && !derecha.trim()) return reply({ text: 'Uso: !spoiler <texto visible>|<texto oculto>' });
    await reply({ text: izquierda + LEER_MAS + derecha });
  },
};
