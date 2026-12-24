const U = require('../lib/utils');
const BMutes = require('../lib/bmutes');

module.exports = {
  name: 'bmute',
  aliases: ['bunmute'],
  privado: true,
  run: async ({ sock, sockPrincipal, msg, senderJid, senderPn, getTarget, args, command, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo los owners pueden usar este comando.' });
    const quitar = command === 'bunmute';
    const citado = msg?.message?.extendedTextMessage?.contextInfo;
    const numero = /^\+\d{5,15}$/.test(args?.[0] || '') ? `${args[0].slice(1)}@s.whatsapp.net` : null;
    const target = getTarget?.() || citado?.mentionedJid?.[0] || citado?.participant || numero;
    const jids = await BMutes.resolver(sock, target);
    if (!jids.length) {
      return reply({ text: U.aPrefijo(`Uso: !${quitar ? 'bunmute' : 'bmute'} @usuario (o responde a un mensaje; también sirve +número).`) });
    }
    const mencion = { mentions: [jids[0]] };
    const nombre = `@${U.userNum(jids[0])}`;

    if (quitar) {
      const estaba = BMutes.desmutear(jids);
      return reply({ text: estaba ? `✅ El bot vuelve a procesar los mensajes de ${nombre}.`
        : `${nombre} no tiene un silencio del bot.`, ...mencion });
    }

    const cuentasBot = [sock?.user?.id, sock?.user?.lid, sockPrincipal?.user?.id, sockPrincipal?.user?.lid];
    if (U.isBotOwner(...jids) || cuentasBot.some(jid => jid && jids.some(id => U.userNum(id) === U.userNum(jid)))) {
      return reply({ text: '⚠️ No puedes aplicar un silencio del bot a un owner ni al propio bot.' });
    }

    BMutes.mutear(jids);
    await reply({ text: `🔇 El bot ignorará los mensajes de ${nombre} en todos los chats sin borrarlos.`, ...mencion });
  },
};
