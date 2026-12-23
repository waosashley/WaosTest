const U = require('../lib/utils');
const StickerBans = require('../lib/stickerbans');
const { esWebpAnimado, leerAudioSticker, enviarStickerConAudio } = require('../lib/audiosticker');
const { enviarPack, repartirStickers } = require('../lib/stickerpack');
const { sendMenu } = require('./menu');
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const Procesos = require('../lib/procesos');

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
    const stickers = [];
    for (const h of hashes) {
      const fp = path.join(U.STICKERS_DIR, `${h}.webp`);
      if (!fs.existsSync(fp)) continue;
      const buffer = fs.readFileSync(fp);
      stickers.push({ buffer, isAnimated: esWebpAnimado(buffer), audio: leerAudioSticker(h) });
    }
    const total = stickers.length;
    if (!total) return reply({ text: `No hay stickers baneados ${etiqueta} disponibles.` });

    const { packs, sueltos } = repartirStickers(stickers);
    const division = packs.length > 1 ? `\n📦 Como eran demasiados stickers, los dividí en ${packs.length} paquetes.` : '';
    await sock.sendMessage(destino, { text: `Stickers baneados ${etiqueta}: ${total}${division}` });
    // Los stickers con audio también van en el pack: su sonido viaja como archivo .opus dentro del zip
    const enviados = await Procesos.seguir('bannedstickers', { grupo: groupJid, usuario: senderJid, detalle: `enviando ${total} stickers` }, async proceso => {
      const publisher = U.getBotName();
      let procesados = 0;
      let enviados = 0;
      for (const [indice, lote] of packs.entries()) {
        if (proceso.cancelado) break;
        const nombre = packs.length > 1 ? `Baneados ${etiqueta} ${indice + 1}/${packs.length}` : `Baneados ${etiqueta}`;
        try {
          const trayPng = await sharp(lote[0].buffer).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
          const items = lote.map(s => ({ buffer: s.buffer, isAnimated: s.isAnimated, audio: s.audio?.ogg || null }));
          await enviarPack(sock, destino, { nombre, publisher, stickers: items, trayPng, onProgreso: n => { proceso.verificar(); proceso.actualizar((procesados + n) / total * 100, 'empaquetando stickers'); } });
          enviados += lote.length;
        } catch (e) {
          if (!proceso.cancelado) console.error('[BANNEDSTICKERS] pack', e.message);
        }
        procesados += lote.length;
      }
      for (const s of sueltos) {
        if (proceso.cancelado) break;
        try {
          if (s.audio) await enviarStickerConAudio(sock, destino, undefined, s.buffer, s.audio.ogg, s.audio.seconds, s.isAnimated);
          else await sock.sendMessage(destino, { sticker: s.buffer });
          enviados++;
        } catch (e) {
          console.error('[BANNEDSTICKERS] envío', e.message);
        }
      }
      return enviados;
    });
    if (enviados < total) return reply({ text: `❌ Solo se enviaron ${enviados} de ${total} stickers baneados.` });
    await reply({ text: destino === senderJid ? '📩 Te envié los stickers baneados por privado.' : '📩 Envié los stickers baneados aquí.' });
  },
};
