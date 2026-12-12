const U = require('../lib/utils');
const { miembrosPorPrefijo, leerPrefijo } = require('./listanum');

const PAUSA_MS = 1000;

module.exports = {
  name: 'kicknum',
  aliases: ['kicknumero'],
  run: async ({ sock, groupJid, args, reply }) => {
    const prefijo = leerPrefijo(args);
    if (!prefijo) return reply({ text: 'Uso: !kicknum <prefijo> (ej. !kicknum 52)' });
    const miembros = await miembrosPorPrefijo(sock, groupJid, prefijo);
    if (miembros.length === 0) return reply({ text: `No hay miembros con el prefijo +${prefijo} para expulsar.` });

    await reply({ text: `⏳ Expulsando a ${miembros.length} miembro(s) con prefijo +${prefijo}...` });
    let expulsados = 0;
    for (const p of miembros) {
      try {
        await sock.groupParticipantsUpdate(groupJid, [p.id], 'remove');
        expulsados++;
      } catch (e) {
        console.error('[KICKNUM]', U.userNum(p.id), e.message);
      }
      await U.sleep(PAUSA_MS);
    }
    await reply({ text: `✅ Expulsados: ${expulsados} de ${miembros.length}.` });
  },
};
