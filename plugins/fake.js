const U = require('../lib/utils');

const USO = 'Uso: !fake <texto falso> @usuario <texto real>';

module.exports = {
  name: 'fake',
  aliases: ['fitnah', 'fakereply'],
  public: true,
  run: async ({ sock, groupJid, getTarget, args, reply }) => {
    const objetivo = getTarget();
    if (!objetivo) return reply({ text: USO });
    const texto = args.join(' ');
    const marca = texto.match(/@\d+/);
    if (!marca) return reply({ text: USO });
    const falso = texto.slice(0, marca.index).trim();
    const real = texto.slice(marca.index + marca[0].length).trim();
    if (!falso || !real) return reply({ text: USO });

    const citado = {
      key: { remoteJid: groupJid, fromMe: false, id: `FAKE${Date.now().toString(16).toUpperCase()}`, participant: objetivo },
      message: { conversation: falso },
    };
    await sock.sendMessage(groupJid, { text: real, mentions: [objetivo] }, { quoted: citado });
  },
};
