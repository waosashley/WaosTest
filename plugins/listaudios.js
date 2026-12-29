const U = require('../lib/utils');
const Saved = require('../lib/savedaudios');

module.exports = {
  name: 'listaudios',
  aliases: ['listaudio'],
  privado: true, // también se ejecuta desde el chat privado con la owner
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, abierto }) => {
    if (!abierto && !U.esDuenaPrincipal(senderJid, senderPn)) return reply({ text: '🔒 Solo la creadora del bot puede usar este comando.' });
    const filtro = args.join(' ').trim();
    const listas = filtro ? [Saved.obtenerLista(filtro)].filter(Boolean) : Saved.listasTodas();
    if (!listas.length) {
      return reply({ text: filtro ? `❌ No existe la lista "${filtro}".` : 'ℹ️ No hay audios guardados.' });
    }

    const enGrupo = groupJid.endsWith('@g.us');
    const destino = enGrupo ? (senderPn || senderJid) : groupJid;
    if (enGrupo) await reply({ text: '📩 Te envío los audios al privado.' });

    for (const lista of listas) {
      await sock.sendMessage(destino, { text: `🎵 *${lista.nombre}*` });
      for (const [i, audio] of lista.audios.entries()) {
        await sock.sendMessage(destino, {
          text: `${i + 1}. ${audio.nombre}\n▶️ !playsaved ${lista.nombre} ${i + 1}`,
        });
        await sock.sendMessage(destino, { audio: Saved.leerArchivo(audio), mimetype: audio.mimetype });
      }
    }
  },
};
