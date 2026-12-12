const U = require('../lib/utils');
const G = require('../lib/gacha');

module.exports = {
  name: 'c',
  aliases: ['claim'],
  public: true,
  run: async ({ msg, groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    // Botón "Reclamar": el id del roll viene en args; respuesta citando el roll: en el contextInfo
    const idRoll = args[0] || msg.message?.extendedTextMessage?.contextInfo?.stanzaId || msg.message?.interactiveResponseMessage?.contextInfo?.stanzaId;
    const roll = idRoll && G.obtenerRoll(idRoll);
    if (!roll || roll.groupJid !== groupJid) return reply({ text: '❌ Responde con *!c* al resultado de *!rw* o *!rg*.' });

    const edad = Date.now() - roll.creado;
    if (edad > G.EXPIRA_MS) {
      G.cerrarRoll(idRoll);
      return reply({ text: '⌛ Ese personaje expiró, ya no se puede reclamar.' });
    }
    if (edad < G.PROTEGIDO_MS && U.userNum(roll.autor) !== U.userNum(senderJid)) {
      const seg = Math.ceil((G.PROTEGIDO_MS - edad) / 1000);
      return reply({ text: `🔒 Protegido: durante ${seg} s más solo quien hizo *!rw* puede reclamarlo.` });
    }

    const p = G.personaje(groupJid, roll.personajeId);
    if (!p) {
      G.cerrarRoll(idRoll);
      return reply({ text: '❌ Ese personaje ya no existe.' });
    }
    const clave = p.origen === 'rawg' ? 'cg' : 'c';
    const espera = G.restanteCooldown(groupJid, senderJid, clave);
    if (espera > 0) return reply({ text: `⏳ Debes esperar *${G.formatoExacto(espera)}* para volver a reclamar.` });
    if (p.duenoJid) return reply({ text: `❌ *${p.nombre}* ya tiene dueño.`, mentions: [p.duenoJid] });

    G.reclamar(groupJid, p, senderJid);
    G.marcarCooldown(groupJid, senderJid, clave);
    G.cerrarRoll(idRoll);
    return reply({ text: `💖 @${U.userNum(senderJid)} reclamó a *${p.nombre}*.`, mentions: [senderJid] });
  },
};
