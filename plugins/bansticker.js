const U = require('../lib/utils');
const { obtenerStickerMessage, obtenerAudioSticker, guardarAudioSticker, leerAudioSticker, leerAudioSha } = require('../lib/audiosticker');
const StickerHash = require('../lib/stickerhash');
const StickerBans = require('../lib/stickerbans');
const AudioFp = require('../lib/audiofp');
const path = require('path');
const fs = require('fs');
// Los owners banean en este grupo; con "global" lo banean en todos (nowarn es opcional). Los admins solo en su grupo.
module.exports = {
  name: 'bansticker',
  privado: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, isAdmin, args, reply }) => {
    const owner = U.isBotOwner(senderJid, senderPn);
    if (!owner && !isAdmin) return reply({ text: '🔒 Solo admins del grupo o owners pueden banear stickers.' });
    // Owners: sin ámbito o "group" = este grupo; "comunidad"/"community"/"com" = grupos de esta comunidad; "global" = todos los grupos
    const alcanceArgs = (args || []).map(a => a.toLowerCase());
    const global = owner && alcanceArgs.includes('global');
    if (!groupJid.endsWith('@g.us') && !global) return reply({ text: 'En privado solo puedes banear globalmente: usa *!bansticker global*.' });
    const comunidadAlcance = owner && !global && alcanceArgs.some(a => ['comunidad', 'community', 'com'].includes(a));
    const nowarn = (args || []).some(a => a.toLowerCase() === 'nowarn');
    const q = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const sticker = obtenerStickerMessage(q);
    if (!sticker?.fileSha256) return reply({ text: 'Responde a un sticker con !bansticker' });
    const fileSha = U.hashToHex(sticker.fileSha256);
    let contentHash = null;
    try {
      const buf = await U.downloadStickerBuffer(sticker);
      contentHash = U.sha256Hex(buf);
      fs.writeFileSync(path.join(U.STICKERS_DIR, `${contentHash}.webp`), buf);
      await StickerHash.registrar(contentHash, buf);
    } catch (e) { console.error('[BANSTICKER-DOWNLOAD]', e.message); }
    // El audio ya se guardó al llegar el sticker directo (por fileSha256). La copia citada casi nunca lo trae, así que solo es respaldo.
    let audioGuardado = !!leerAudioSticker(fileSha);
    const audioCitado = obtenerAudioSticker(q);
    if (!audioGuardado && audioCitado) {
      try { await guardarAudioSticker(fileSha, audioCitado); audioGuardado = true; } catch (e) { console.error('[BANSTICKER-AUDIO]', e.message); }
    }
    const audio = audioGuardado || audioCitado;
    // Hash del archivo de audio: se banea junto al sticker para cazar otros stickers con el mismo sonido.
    const audioSha = leerAudioSha(fileSha) || (audioCitado?.fileSha256 ? U.hashToHex(audioCitado.fileSha256) : null);
    const entry = U.stickerCommands[fileSha];
    if (entry) {
      if (entry.fileSha) delete U.stickerCommands[entry.fileSha];
      if (entry.contentHash) delete U.stickerCommands[entry.contentHash];
      U.saveJSON('stickerCommands.json', U.stickerCommands);
    }
    const entrada = nowarn ? { nowarn: true } : true;
    // Huella del sonido: caza otros stickers con el mismo audio aunque esté recodificado
    let huellaGuardada = false;
    const oggLocal = leerAudioSticker(fileSha);
    console.error('[DIAG-BAN-OGG]', 'ogg_guardado=', !!oggLocal);
    if (oggLocal) {
      try {
        const huella = await AudioFp.huellaDeAudio(oggLocal.ogg);
        console.error('[DIAG-BAN-HUELLA]', 'pares=', huella.length);
        if (huella.length) { AudioFp.guardarHuella(fileSha, huella); huellaGuardada = true; }
      } catch (e) { console.error('[BANSTICKER-HUELLA]', e.message); }
    }
    const hashes = [fileSha, contentHash, audioSha, huellaGuardada ? `fp:${fileSha}` : null].filter(Boolean);
    let comunidad = null;
    if (comunidadAlcance) comunidad = await U.comunidadDe(sock, groupJid).catch(() => null);
    if (global) StickerBans.banearGlobal(hashes, entrada);
    else if (comunidadAlcance && comunidad) StickerBans.banearComunidad(comunidad, hashes, entrada);
    else if (comunidadAlcance) return reply({ text: '❌ Este grupo no pertenece a una comunidad.' });
    else StickerBans.banearGrupo(groupJid, hashes, entrada);
    const ctx = msg.message?.extendedTextMessage?.contextInfo;
    if (ctx?.stanzaId) {
      const esBot = U.userNum(ctx.participant) === U.userNum(sock.user?.id);
      await sock.sendMessage(groupJid, {
        delete: { remoteJid: groupJid, fromMe: esBot, id: ctx.stanzaId, participant: ctx.participant },
      }).catch(e => console.error('[BANSTICKER-DELETE]', e.message));
    }
    const alcance = global ? 'en todos los grupos y comunidades' : comunidadAlcance ? 'en la comunidad de este grupo' : 'en este grupo';
    const estado = !contentHash ? 'sin webp (no se pudo descargar)' : audioGuardado ? 'con audio guardado' : 'sin audio detectado';
    return reply({ text: `🚫 Sticker baneado ${alcance} (${estado}).` });
  },
};
