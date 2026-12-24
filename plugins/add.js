const MAX_NUMEROS = 5;
const COOLDOWN_MS = 60 * 1000;
const ultimoUso = new Map(); // groupJid -> momento del último !add aceptado

module.exports = {
  name: 'add',
  aliases: ['agregar'],
  run: async ({ sock, groupJid, args, reply }) => {
    const numeros = [...new Set(args.map(a => a.replace(/\D/g, '')).filter(Boolean))];
    if (numeros.length === 0) return reply({ text: 'Uso: !add <número con código de país> (ej. !add 521234567890)' });
    if (numeros.length > MAX_NUMEROS) return reply({ text: `❌ Máximo ${MAX_NUMEROS} números por uso (enviaste ${numeros.length}). No se agregó a nadie.` });

    const restante = (ultimoUso.get(groupJid) ?? -Infinity) + COOLDOWN_MS - Date.now();
    if (restante > 0) return reply({ text: `⏳ Espera ${Math.ceil(restante / 1000)} s para volver a usar !add en este grupo.` });
    ultimoUso.set(groupJid, Date.now());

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
