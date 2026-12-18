const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const { esWebpAnimado } = require('../lib/audiosticker');
const { enviarPack } = require('../lib/stickerpack');
const { sendMenu } = require('./menu');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

// WhatsApp exige entre 3 y 30 stickers por pack, todos estáticos o todos animados.
const MAX_POR_PACK = 30;

// Reparte en partes equilibradas; los que no alcanzan para un pack se devuelven sueltos.
function repartir(stickers) {
  if (stickers.length < 3) return { packs: [], sueltos: stickers };
  const n = Math.ceil(stickers.length / MAX_POR_PACK);
  const base = Math.floor(stickers.length / n);
  const extra = stickers.length % n;
  const packs = [];
  let pos = 0;
  for (let i = 0; i < n; i++) {
    const size = base + (i < extra ? 1 : 0);
    packs.push(stickers.slice(pos, pos + size));
    pos += size;
  }
  return { packs, sueltos: [] };
}

// Ámbitos: grupo (cualquier admin), comunidad y global (solo owners)
const AMBITOS = {
  grupo: ['grupo', 'group'],
  comunidad: ['comunidad', 'community', 'com'],
  global: ['global'],
};

function ambitoDe(args) {
  const a = (args || []).find(x => x.toLowerCase() !== 'here');
  if (!a) return null;
  return Object.keys(AMBITOS).find(k => AMBITOS[k].includes(a.toLowerCase())) || null;
}

module.exports = {
  name: 'bannedstickers',
  aliases: ['stickersbans', 'stickerbans'],
  public: true,
  privado: true,
  run: async ({ senderJid, senderPn, groupJid, sock, args, isAdmin, reply }) => {
    const owner = U.isBotOwner(senderJid, senderPn);
    const enPrivado = !groupJid.endsWith('@g.us');
    const puedeVerGrupo = !enPrivado && (owner || isAdmin);
    let ambito = ambitoDe(args);
    if (!ambito && (args || []).some(a => a.toLowerCase() === 'here')) ambito = owner ? 'global' : 'grupo';
    if (enPrivado) {
      if (!owner) return reply({ text: '🔒 Solo la dueña, owners y VIP pueden usar esto en privado.' });
      if (!ambito) ambito = 'global';
      if (ambito !== 'global') return reply({ text: 'En privado solo puedo mostrar los stickers globales: usa *!bannedstickers global*.' });
    }

    if (!ambito) {
      const filas = [];
      if (puedeVerGrupo) filas.push({ title: 'Este grupo', description: 'Stickers baneados en este grupo', id: '!bannedstickers grupo' });
      if (owner) {
        filas.unshift(
          { title: 'Global', description: 'Stickers baneados en todos los grupos y comunidades', id: '!bannedstickers global' },
          { title: 'Comunidad', description: 'Stickers baneados en la comunidad de este grupo', id: '!bannedstickers comunidad' },
        );
      }
      if (!filas.length) return reply({ text: '🔒 Solo admins pueden ver los stickers baneados de este grupo.' });
      return sendMenu({
        sock, groupJid,
        body: '🚫 *Stickers baneados*\n\n¿Qué stickers baneados quieres ver?',
        buttonTitle: 'Elegir ámbito',
        sections: [{ title: 'Ámbito', rows: filas }],
      });
    }

    if (ambito !== 'grupo' && !owner) return reply({ text: '🔒 Solo owners pueden ver los baneos de comunidad o globales.' });
    if (ambito === 'grupo' && !puedeVerGrupo) return reply({ text: '🔒 Solo admins pueden ver los baneos de este grupo.' });

    let hashes;
    let etiqueta;
    if (ambito === 'global') {
      hashes = StickerBans.listarGlobales();
      etiqueta = 'globales';
    } else if (ambito === 'comunidad') {
      const comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
      if (!comunidad) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });
      hashes = [...new Set([...StickerBans.listarComunidad(comunidad)])];
      etiqueta = 'en la comunidad';
    } else {
      hashes = StickerBans.listarEn(groupJid);
      etiqueta = 'en este grupo';
    }

    if (!hashes.length) return reply({ text: `No hay stickers baneados ${etiqueta}.` });
    const destino = (args || []).some(a => a.toLowerCase() === 'here') ? groupJid : senderJid;
    const estaticos = [];
    const animados = [];
    for (const h of hashes) {
      const fp = path.join(U.STICKERS_DIR, `${h}.webp`);
      if (!fs.existsSync(fp)) continue;
      const buffer = fs.readFileSync(fp);
      (esWebpAnimado(buffer) ? animados : estaticos).push({ buffer, isAnimated: esWebpAnimado(buffer) });
    }
    const total = estaticos.length + animados.length;
    if (!total) return reply({ text: `No hay stickers baneados ${etiqueta} disponibles.` });

    await sock.sendMessage(destino, { text: `Stickers baneados ${etiqueta}: ${total}` });
    const { packs: packsEstaticos, sueltos: sueltosEstaticos } = repartir(estaticos);
    const { packs: packsAnimados, sueltos: sueltosAnimados } = repartir(animados);
    const packs = [...packsEstaticos, ...packsAnimados];
    const publisher = U.getBotName();
    for (let i = 0; i < packs.length; i++) {
      const lote = packs[i];
      const trayPng = await sharp(lote[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const nombre = packs.length > 1 ? `Baneados ${etiqueta} ${i + 1}/${packs.length}` : `Baneados ${etiqueta}`;
      try {
        await enviarPack(sock, destino, { nombre, publisher, stickers: lote, trayPng });
      } catch (e) {
        console.error('[BANNEDSTICKERS] pack', e.message);
      }
    }
    for (const s of [...sueltosEstaticos, ...sueltosAnimados]) {
      await sock.sendMessage(destino, { sticker: s.buffer }).catch(() => {});
    }
    await reply({ text: destino === senderJid ? '📩 Te envié los stickers baneados por privado.' : '📩 Envié los stickers baneados aquí.' });
  },
};
