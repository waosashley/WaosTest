const U = require('../lib/utils');
const Saved = require('../lib/savedaudios');

module.exports = {
  name: 'playsaved',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const [lista, ...resto] = args;
    const consulta = resto.join(' ').trim();
    if (!lista || !consulta) return reply({ text: 'Uso: !playsaved Nombre de lista (nombre del audio o número)' });

    const encontrado = Saved.buscarAudio(lista, consulta);
    if (!encontrado) return reply({ text: `❌ No encontré "${consulta}" en la lista ${lista}.` });

    await sock.sendMessage(groupJid, {
      audio: Saved.leerArchivo(encontrado.audio),
      mimetype: encontrado.audio.mimetype,
    }, { quoted: msg });
  },
};
