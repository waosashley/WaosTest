const U = require('../lib/utils');
const AG = require('../lib/adminGrupos');

const PAUSA_MS = 400; // entre grupos, para no mandar todos los cambios de golpe
const numerosDe = p => [p.id, p.lid, p.phoneNumber].filter(Boolean).map(U.userNum);
const buscar = (meta, nums) => meta?.participants?.find(p => numerosDe(p).some(n => nums.has(n)));
const esAdmin = p => p?.admin === 'admin' || p?.admin === 'superadmin';

// Da admin a alguien en todos los grupos de la comunidad. El grupo de avisos no se toca:
// ser admin ahí es administrar la comunidad entera.
module.exports = {
  name: 'promotec',
  run: async ({ sock, msg, groupJid, senderJid, senderPn, isAdmin, isOwner, getTarget, reply, pausa = PAUSA_MS }) => {
    if (!isAdmin) return;
    const target = AG.usuarioMencionado(msg) || getTarget();
    if (!target) return reply({ text: 'Uso: !promotec @usuario (desde un grupo de la comunidad)' });

    const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    if (!comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });
    let metas;
    try { metas = Object.values(await sock.groupFetchAllParticipating()); }
    catch (e) { console.error('[PROMOTEC]', e.message); return reply({ text: '❌ No pude leer los grupos de la comunidad.' }); }

    const madre = metas.find(g => g.id === comunidad);
    const suyos = metas.filter(g => g.linkedParent === comunidad);
    const avisos = suyos.find(g => g.isCommunityAnnounce);
    // Con ser admin de un solo grupo no basta para repartir admin en los demás
    const quien = new Set([senderJid, senderPn].filter(Boolean).map(U.userNum));
    if (!isOwner && ![madre, avisos].some(g => esAdmin(buscar(g, quien)))) {
      return reply({ text: '🔒 Solo los admins de la comunidad y el staff del bot pueden usar !promotec.' });
    }

    // Cada grupo puede nombrar a la persona por su número o por su LID: se juntan los dos
    const nums = new Set([U.userNum(target)]);
    for (const g of metas) { const p = buscar(g, nums); if (p) numerosDe(p).forEach(n => nums.add(n)); }
    const bot = new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map(U.userNum));

    const r = { ok: [], ya: [], ausente: [], sinBot: [], fallo: [] };
    for (const g of suyos.filter(x => x !== avisos)) {
      const nombre = g.subject || 'Grupo sin nombre';
      const p = buscar(g, nums);
      if (!p) { r.ausente.push(nombre); continue; }
      if (esAdmin(p)) { r.ya.push(nombre); continue; }
      if (!esAdmin(buscar(g, bot))) { r.sinBot.push(nombre); continue; }
      if (r.ok.length + r.fallo.length) await new Promise(f => setTimeout(f, pausa));
      try {
        const res = await sock.groupParticipantsUpdate(g.id, [p.id], 'promote');
        (String(res?.[0]?.status) === '200' ? r.ok : r.fallo).push(nombre);
      } catch (e) { console.error('[PROMOTEC]', g.id, e.message); r.fallo.push(nombre); }
    }

    const quienEs = `@${U.userNum(target)}`;
    const lineas = [r.ok.length ? `👑 ${quienEs} ahora es admin en ${r.ok.length} ${r.ok.length === 1 ? 'grupo' : 'grupos'} de la comunidad.`
      : r.ya.length && !r.sinBot.length && !r.fallo.length ? `👑 ${quienEs} ya era admin en todos los grupos en los que está.`
        : `❌ No pude dar admin a ${quienEs} en ningún grupo nuevo.`];
    const lista = (titulo, xs) => { if (xs.length) lineas.push(`${titulo}: ${xs.join(', ')}`); };
    if (r.ok.length) lista('Ya era admin en', r.ya);
    lista('No está en', r.ausente);
    lista('No soy admin en', r.sinBot);
    lista('WhatsApp no lo permitió en', r.fallo);
    return reply({ text: lineas.join('\n'), mentions: [target] });
  },
};
