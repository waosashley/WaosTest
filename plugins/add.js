module.exports = {
  name: 'add',
  aliases: ['agregar'],
  run: async ({ sock, groupJid, args, reply }) => {
    const numeros = [...new Set(args.map(a => a.replace(/\D/g, '')).filter(Boolean))];
    if (numeros.length === 0) return reply({ text: 'Uso: !add <número con código de país> (ej. !add 521234567890)' });

    const registrados = (await sock.onWhatsApp(...numeros.map(n => `${n}@s.whatsapp.net`)))
      .filter(r => r.exists)
      .map(r => r.jid);
    if (registrados.length === 0) return reply({ text: '❌ Ninguno de esos números tiene WhatsApp.' });

    try {
      const resultados = await sock.groupParticipantsUpdate(groupJid, registrados, 'add');
      const ok = resultados.filter(r => String(r.status) === '200').length;
      await reply({ text: `✅ Agregados: ${ok} de ${registrados.length}.` + (ok < registrados.length ? '\nAlgunos no se pudieron agregar (privacidad del grupo o bloqueo).' : '') });
    } catch (e) {
      await reply({ text: '❌ No pude agregar a los participantes. ¿El bot es administrador del grupo?' });
    }
  },
};
