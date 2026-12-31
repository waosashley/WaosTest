const U = require('../lib/utils');

// !kickall: expulsa a TODO el grupo (solo dueña y owners). Doble confirmación:
//   1) !kickall            → aviso: "¿Estás seguro? Esta acción no se puede revertir"
//   2) !kickall confirmar  → aviso: "¿Completamente seguro?"
//   3) !kickall definitivo → expulsa a todos
// Cancelable con !kickall cancelar. Cada paso caduca en 90 segundos.

const CADUCA_MS = 90_000;
const LOTE = 30;         // cuántos expulsa por llamada a WhatsApp
const PAUSA_LOTE_MS = 300; // respiro entre lotes, solo si quedan más

const SI = new Set(['confirmar', 'si', 'sí']);
const FINAL = new Set(['definitivo', 'final', 'elimina']);

const ACEPTADOS = 'solo entiende: *confirmar*, *definitivo* o *cancelar*';

// Estado pendiente por (grupo, número del que invoca): { etapa, jids, expira }
const pendientes = new Map();

const claveDe = (groupJid, senderJid) => `${groupJid}|${U.userNum(senderJid)}`;
const viva = p => p && p.expira > Date.now();

// A quiénes puede expulsar: nadie protegido (bot, admins, dueña, owners, testers ni VIP)
async function listaExpulsables(sock, groupJid) {
  const meta = await sock.groupMetadata(groupJid);
  const bots = new Set([U.userNum(sock.user.id), U.userNum(sock.user.lid)].filter(Boolean));
  const hoy = [];
  for (const p of meta.participants) {
    const nums = [p.id, p.lid, p.phoneNumber].filter(Boolean).map(U.userNum);
    if (p.admin || nums.some(n => bots.has(n)) || U.isBotOwner(...nums)) continue;
    hoy.push(p.id);
  }
  return { meta, jids: hoy };
}

async function expulsarTodos(sock, groupJid, jids) {
  let ok = 0, fallos = 0;
  for (let i = 0; i < jids.length; i += LOTE) {
    const lote = jids.slice(i, i + LOTE);
    try {
      const res = await sock.groupParticipantsUpdate(groupJid, lote, 'remove');
      for (const r of [].concat(res || [])) (r.status === 'success' || r.status === '200') ? ok++ : fallos++;
      if (!res) fallos += lote.length;
    } catch (e) {
      console.error('[KICKALL] lote:', e.message);
      // reintenta el lote uno por una, por si uno era el problema
      for (const jid of lote) {
        try { await sock.groupParticipantsUpdate(groupJid, [jid], 'remove'); ok++; }
        catch { fallos++; }
      }
    }
    if (i + LOTE < jids.length) await new Promise(r => setTimeout(r, PAUSA_LOTE_MS));
  }
  return { ok, fallos };
}

module.exports = {
  name: 'kickall',
  aliases: ['expulsartodos'],
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply }) => {
    if (!groupJid?.endsWith('@g.us')) return reply({ text: 'Este comando va dentro del grupo que quieres vaciar.' });

    // Permisos: solo dueña, testers y owners (jerarquía habitual del bot)
    if (!U.esDuenaPrincipal(senderJid, senderPn)) {
      return reply({ text: '⛔ Solo la dueña y los owners pueden usar *!kickall*.' });
    }

    const clave = claveDe(groupJid, senderJid);
    const arg = (args[0] || '').toLowerCase();

    if (arg === 'cancelar') {
      if (!pendientes.delete(clave)) return reply({ text: 'No hay ninguna expulsión en curso.' });
      return reply({ text: '👌 Cancelado. Nadie fue expulsado.' });
    }

    const vigente = viva(pendientes.get(clave));

    // Segunda y última confirmación → ejecutar
    if (vigente && pendientes.get(clave).etapa === 2 && (SI.has(arg) || FINAL.has(arg) || !arg)) {
      const { jids } = pendientes.get(clave);
      pendientes.delete(clave);
      if (!jids.length) return reply({ text: 'Nadie queda por expulsar.' });
      await reply({ text: `🔥 Va. Expulsando a ${jids.length}...` });
      const { ok, fallos } = await expulsarTodos(sock, groupJid, jids);
      return reply({
        text: `✅ Terminado: expulsados *${ok}* de ${jids.length}`
          + (fallos ? `\n⚠️ No se pudo con ${fallos} (admins de más arriba o salieron solos).` : ''),
      });
    }

    // Primera confirmación
    if (vigente && pendientes.get(clave).etapa === 1 && (SI.has(arg) || !arg)) {
      pendientes.set(clave, { ...pendientes.get(clave), etapa: 2, expira: Date.now() + CADUCA_MS });
      return reply({ text: [
        '❓ Última pregunta: *¿Completamente seguro?*',
        `Si escribes *!kickall definitivo*, expulso a ${pendientes.get(clave).jids.length} personas AHORA MISMO.`,
        `(tienes ${CADUCA_MS / 1000}s)`,
      ].join('\n') });
    }

    if (arg && arg !== 'confirmar' && arg !== 'definitivo' && !SI.has(arg) && !FINAL.has(arg)) {
      return reply({ text: `No entiendo *"${arg}"* para !kickall: ${ACEPTADOS}.` });
    }

    // Empezar de cero: recuento y primer aviso
    const { jids } = await listaExpulsables(sock, groupJid);
    if (!jids.length) return reply({ text: 'En este grupo solo quedan admins y cuentas protegidas: no hay a quién expulsar.' });
    pendientes.set(clave, { etapa: 1, jids, expira: Date.now() + CADUCA_MS });
    return reply({ text: [
      `⚠️ *¡Atención!* Vas a expulsar a *TODOS* los miembros del grupo (${jids.length} personas).`,
      'Los admins y las cuentas protegidas (dueña, owners, testers y VIP) no se tocan.',
      '',
      '*¿Estás seguro? Esta acción NO se puede revertir.*',
      `Para seguir: *!kickall confirmar* (${CADUCA_MS / 1000}s)`,
      'Para dejarlo: *!kickall cancelar*',
    ].join('\n') });
  },
};
