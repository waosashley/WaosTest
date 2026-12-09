const Mutes = require('../lib/mutes');
const R = require('../lib/recordatorios');

const USO = 'Uso: !recordar <tiempo> <texto>\nEj: !recordar 10m llamar a mamá (tiempo: s, m, h o d; máx. 7d)';

module.exports = {
  name: 'recordar',
  public: true,
  run: async ({ senderJid, groupJid, args, reply }) => {
    const ms = Mutes.parseDuracion(args[0]);
    const texto = args.slice(1).join(' ').trim();
    if (!ms || !texto) return reply({ text: USO });
    if (!R.programar({ groupJid, jid: senderJid, texto, ms })) return reply({ text: '⚠️ El máximo es 7 días.' });
    return reply({ text: `✅ Te recordaré en ${Mutes.formatoRestante(ms)}.` });
  },
};
