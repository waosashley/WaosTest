const U = require('./utils');

// Configuración por grupo: { [groupJid]: { mod: jid del bot de moderación, limite: número (ausente = apagado) } }
const config = U.loadJSON('warnLimit.json', {});

const REGEX_TOTALES = [
  /Total de advertencias:\s*`?(\d+)`?/i,
  /Advertencias totales\s*`?\(?(\d+)\)?`?/i,
];

function leerTotal(texto) {
  for (const regex of REGEX_TOTALES) {
    const m = texto.match(regex);
    if (m) return Number(m[1]);
  }
  return 0;
}

function obtener(groupJid) {
  return config[groupJid] || {};
}

function guardar() {
  U.saveJSON('warnLimit.json', config);
}

function setMod(groupJid, jid) {
  config[groupJid] = { ...obtener(groupJid), mod: jid };
  guardar();
}

function quitarMod(groupJid) {
  const { mod, ...resto } = obtener(groupJid);
  config[groupJid] = resto;
  guardar();
}

function setLimite(groupJid, limite) {
  config[groupJid] = { ...obtener(groupJid), limite };
  guardar();
}

function quitarLimite(groupJid) {
  const { limite, ...resto } = obtener(groupJid);
  config[groupJid] = resto;
  guardar();
}

function esMod(groupJid, msg) {
  const mod = obtener(groupJid).mod;
  if (!mod) return false;
  const num = U.userNum(mod);
  return [msg.key.participant, msg.key.participantAlt].some(j => j && U.userNum(j) === num);
}

function primeraMencion(msg) {
  const contexto = Object.values(msg.message || {}).find(m => m?.contextInfo?.mentionedJid?.length);
  return contexto?.contextInfo.mentionedJid[0] || null;
}

// Expulsa de la comunidad. Si falla, saca al usuario de cada grupo de la comunidad donde esté.
async function expulsar(sock, groupJid, comunidad, objetivo) {
  let errorComunidad = null;
  if (comunidad) {
    try {
      await sock.communityParticipantsUpdate(comunidad, [objetivo], 'remove');
      return 'comunidad';
    } catch (e) {
      errorComunidad = e;
      console.error('[WARNLIMIT] communityParticipantsUpdate:', e.message);
    }
  }

  const num = U.userNum(objetivo);
  const grupos = Object.values(await sock.groupFetchAllParticipating().catch(() => ({})));
  const objetivos = grupos.filter(g => g.id === groupJid || (comunidad && g.linkedParent === comunidad));
  let expulsadoEn = 0;
  let errorGrupo = null;
  for (const g of objetivos) {
    const presente = (g.participants || []).some(p => U.userNum(p.id) === num || U.userNum(p.lid) === num);
    if (!presente) continue;
    try {
      await sock.groupParticipantsUpdate(g.id, [objetivo], 'remove');
      expulsadoEn++;
    } catch (e) {
      errorGrupo = e;
      console.error('[WARNLIMIT] groupParticipantsUpdate:', g.id, e.message);
    }
  }
  if (expulsadoEn > 0) return 'grupo';
  throw errorComunidad || errorGrupo || new Error('no estaba en ningún grupo de la comunidad');
}

// Lee el aviso del bot de moderación y expulsa si las advertencias alcanzan el límite configurado.
async function procesar(sock, msg, groupJid, text) {
  const { limite } = obtener(groupJid);
  if (!limite || !text || !esMod(groupJid, msg)) return false;
  const total = leerTotal(text);
  if (!total || total < limite) return false;

  let meta;
  try { meta = await sock.groupMetadata(groupJid); }
  catch (e) { console.error('[WARNLIMIT]', e.message); return false; }

  // Con mención real se usa esa; si no, el número escrito en el aviso (@123…)
  const num = text.match(/@(\d{5,})/)?.[1];
  const enGrupo = num && meta.participants.find(p => U.userNum(p.id) === num || U.userNum(p.lid) === num);
  const objetivo = primeraMencion(msg)
    || (enGrupo && (enGrupo.id || enGrupo.lid))
    || (num && (num.length > 13 ? `${num}@lid` : `${num}@s.whatsapp.net`));
  if (!objetivo) {
    console.warn('[WARNLIMIT] Aviso sin usuario identificable, no se expulsa');
    return false;
  }

  const comunidad = meta.linkedParent || (meta.isCommunity ? groupJid : null);
  const participante = meta.participants.find(p => p.id === objetivo || p.lid === objetivo);
  // El filtro de owner de index.js no cubre comunidades: se comprueba aquí
  if (U.isBotOwner(objetivo, participante?.id, participante?.lid, participante?.phoneNumber)) {
    console.warn('[WARNLIMIT] Owner/VIP protegida, no se expulsa:', objetivo);
    return false;
  }

  let resultado;
  try {
    resultado = await expulsar(sock, groupJid, comunidad, objetivo);
  } catch (e) {
    console.error('[WARNLIMIT]', e.message);
    await sock.sendMessage(groupJid, {
      text: `❌ No pude expulsar a @${U.userNum(objetivo)} (${total} advertencias): ${e.message}`,
      mentions: [objetivo],
    }).catch(() => {});
    return false;
  }
  delete U.warns[`${groupJid}:${objetivo}`];
  U.saveJSON('warns.json', U.warns);
  await sock.sendMessage(groupJid, {
    text: `🚪 @${U.userNum(objetivo)} expulsado${resultado === 'comunidad' ? ' de la comunidad' : ' del grupo'}: llegó a ${total} advertencias (límite ${limite}).`,
    mentions: [objetivo],
  }).catch(() => {});
  return true;
}

module.exports = { obtener, setMod, quitarMod, setLimite, quitarLimite, procesar };
