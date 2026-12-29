const U = require('../lib/utils');

module.exports = {
  name: 'grouplist',
  public: true,
  run: async ({ sock, senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    const grupos = Object.values(await sock.groupFetchAllParticipating());
    if (grupos.length === 0) return reply({ text: 'El bot no está en ningún grupo.' });
    const lista = grupos.map((g, i) => `${i + 1}. ${g.subject || 'Sin nombre'} (${g.participants?.length || 0} miembros)\n   ${g.id}`).join('\n');
    await reply({ text: `📋 Grupos (${grupos.length}):\n\n${lista}` });
  },
};
