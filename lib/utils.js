const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { downloadContentFromMessage, generateWAMessageFromContent, proto } = require('@whiskeysockets/baileys');
const ff = require('./ffmpeg');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STICKERS_DIR = path.join(DATA_DIR, 'stickers');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
// Imágenes base que usan los comandos (p. ej. saoriglobo.png); se versionan en el repo
const PLANTILLAS_DIR = path.join(DATA_DIR, 'img', 'archivos de plantilla');
// Temporales de conversión (ffmpeg). Nunca usar /tmp del sistema: en el VPS es un tmpfs pequeño.
const TMP_DIR = process.env.BOT_TMP_DIR || path.join(DATA_DIR, 'tmp');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(STICKERS_DIR)) fs.mkdirSync(STICKERS_DIR, { recursive: true });
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });
if (!fs.existsSync(PLANTILLAS_DIR)) fs.mkdirSync(PLANTILLAS_DIR, { recursive: true });
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
// Al arrancar no hay comandos en curso: se borran restos de un cierre a mitad de conversión.
for (const f of fs.readdirSync(TMP_DIR)) fs.rmSync(path.join(TMP_DIR, f), { force: true, recursive: true });

function loadJSON(file, fallback) {
  const fp = path.join(DATA_DIR, file);
  if (fs.existsSync(fp)) return JSON.parse(fs.readFileSync(fp, 'utf8'));
  return fallback;
}
function saveJSON(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

// ---------- Estado persistente ----------
const warns = loadJSON('warns.json', {});
const bannedWords = loadJSON('bannedWords.json', {});
const bannedStickers = loadJSON('bannedStickers.json', {});
// Comando que se envía al grupo al borrar un sticker baneado ({user} = número de quien lo envió).
// Para desactivarlo, define STICKER_WARN_TEMPLATE vacío.
const STICKER_WARN_TEMPLATE = process.env.STICKER_WARN_TEMPLATE ?? '#warn @{user} Sticker Inapropiado - Moderación Automatica';
// Mismo uso que STICKER_WARN_TEMPLATE, pero para imágenes baneadas (!banimagen).
const IMAGE_WARN_TEMPLATE = process.env.IMAGE_WARN_TEMPLATE ?? '#warn @{user} Imagen Inapropiada - Moderación Automatica';
const stickerCommands = loadJSON('stickerCommands.json', {});
const mutedUsers = loadJSON('mutedUsers.json', {});
const triviaWins = loadJSON('triviaWins.json', {});
const triviaStreak = loadJSON('triviaRacha.json', {}); // { [jid]: aciertos seguidos (global) }
const triviaShield = loadJSON('triviaShield.json', { on: false }); // { on: bool } shield global de trivias de la creadora
const blockedCmds = loadJSON('blockedCmds.json', {}); // { [groupJid]: [nombreComando] }
const stickerWarnsOff = loadJSON('stickerWarnsOff.json', {}); // { [groupJid]: true } → sin #warn por stickers baneados
const stickerSinProteccion = loadJSON('stickerSinProteccion.json', {}); // { [num]: true } → owner/admin sin exención global de stickers baneados
const blockedCmdMsgs = loadJSON('blockedCmdMsgs.json', {}); // { [groupJid]: { [nombreComando]: mensaje } }
const groupBannedWords = loadJSON('groupBannedWords.json', {}); // { [groupJid]: [palabra] }
const groupBanStrikes = loadJSON('groupBanStrikes.json', {}); // { [groupJid:senderJid]: intentos de evasión }

// ---------- Estado en memoria ----------
const activeGames = new Map();      // ruleta rusa
const pendingTrivia = new Map();    // trivia math

// ---------- Helpers ----------
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalizeText(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '+': 't' };

// Quita separadores, símbolos, leet y letras repetidas para cazar evasiones tipo "z4n.a-h0r1a"
function squashText(s) {
  return normalizeText(s)
    .replace(/[0-9@$!+]/g, c => LEET[c])
    .replace(/[^\p{L}]/gu, '')
    .replace(/(\p{L})\1{2,}/gu, '$1');
}

function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Tolerancia de errores según longitud: hasta 5 letras exactas, 6-8 un cambio, 9+ dos.
function toleranciaPalabra(len) {
  return len <= 5 ? 0 : len <= 8 ? 1 : 2;
}

// Indica si el texto contiene la palabra baneada, aunque tenga letras faltantes, sobrantes o cambiadas.
// Una frase entre comillas se guarda con comillas y se compara exacta (sin tolerancia ni leet)
const FRASE_RE = /^\s*"(.+)"\s*$/;
function parsearPalabraBaneada(entrada) {
  const m = String(entrada).match(FRASE_RE);
  if (m) return `"${m[1].replace(/\s+/g, ' ').trim()}"`;
  return String(entrada).trim();
}

function contieneBaneada(texto, palabra) {
  const frase = String(palabra).match(FRASE_RE);
  if (frase) {
    const objetivo = normalizeText(frase[1]).replace(/\s+/g, ' ').trim();
    const t = normalizeText(texto).replace(/\s+/g, ' ');
    return !!objetivo && t.includes(objetivo);
  }
  const w = squashText(palabra);
  if (!w) return normalizeText(texto).includes(normalizeText(palabra));
  const t = squashText(texto);
  const k = toleranciaPalabra(w.length);
  // Palabras cortas: solo cuenta como palabra completa, para no cazar partes de otras palabras (r34 en "recreando")
  if (k === 0) return texto.split(/\s+/).some(p => squashText(p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')) === w);
  for (let len = Math.max(1, w.length - k); len <= w.length + k; len++) {
    for (let i = 0; i + len <= t.length; i++) {
      if (levenshtein(t.slice(i, i + len), w) <= k) return true;
    }
  }
  return false;
}

function userNum(jid) {
  if (!jid) return '';
  return String(jid).split(':')[0].split('@')[0];
}

// Comunidad a la que pertenece un grupo (o null). Se cachea solo cuando la consulta tiene éxito.
const comunidadesCache = new Map();
// Lectura síncrona de la comunidad ya conocida (la caché la rellena comunidadDe)
const comunidadCacheada = groupJid => comunidadesCache.get(groupJid) || null;
async function comunidadDe(sock, groupJid) {
  if (comunidadesCache.has(groupJid)) return comunidadesCache.get(groupJid);
  const meta = await sock.groupMetadata(groupJid);
  const comunidad = meta.linkedParent || (meta.isCommunity ? groupJid : null);
  comunidadesCache.set(groupJid, comunidad);
  return comunidad;
}

async function isSenderAdmin(sock, groupJid, userJid) {
  const meta = await sock.groupMetadata(groupJid);
  const num = userNum(userJid);
  const p = meta.participants.find(
    p => userNum(p.id) === num || userNum(p.lid) === num
  );
  if (!p) return false;
  return p.admin === 'admin' || p.admin === 'superadmin';
}

// Dueñas del bot: la principal (primera en activar OWNER_PHRASE) y las owners añadidas con !addvip.
const principalIds = loadJSON('principal.json', []); // [número] de la dueña principal
const ownerIds = loadJSON('owners.json', []); // [número] activados con OWNER_PHRASE
const vipIds = loadJSON('vips.json', []); // [número] con privilegios de la dueña principal (!owner)
// Owners temporales: { [número]: timestamp de expiración en ms }. Se comprueban al vuelo; no necesitan timers.
const tempOwners = loadJSON('tempOwners.json', {});
// VIP temporales con la misma forma que los owners temporales
const tempVips = loadJSON('tempVips.json', {});
function expiracionVigente(mapa, archivo, num) {
  const hasta = mapa[num];
  if (!hasta) return false;
  if (hasta > Date.now()) return true;
  delete mapa[num];
  saveJSON(archivo, mapa);
  return false;
}
function tempOwnerVigente(num) {
  return expiracionVigente(tempOwners, 'tempOwners.json', num);
}
function tempVipVigente(num) {
  return expiracionVigente(tempVips, 'tempVips.json', num);
}
// Prefijo de comandos (un solo símbolo). Lo cambia solo la dueña principal con !setprefix.
const prefijoCfg = loadJSON('prefix.json', { prefijo: '!' });
const getPrefix = () => prefijoCfg.prefijo;
function setPrefix(simbolo) {
  prefijoCfg.prefijo = simbolo;
  saveJSON('prefix.json', prefijoCfg);
}
// Nombre que aparece como título en los menús. Lo cambia un owner con !setbotname.
const botNameCfg = loadJSON('botname.json', { nombre: '✨ ASHPPIE_BOT_V1.3 ✨' });
const getBotName = () => botNameCfg.nombre;
function setBotName(nombre) {
  botNameCfg.nombre = nombre;
  saveJSON('botname.json', botNameCfg);
}
function esComando(texto) {
  return (texto || '').trim().startsWith(getPrefix());
}
function quitarPrefijo(texto) {
  const p = getPrefix();
  return texto.startsWith(p) ? texto.slice(p.length) : texto;
}
// Acepta un único espacio tras el prefijo ("! menu" → "!menu"); dos o más espacios no se tocan
function normalizarComando(texto) {
  const p = getPrefix();
  const t = (texto || '').trim();
  if (t.startsWith(p + ' ') && !t.startsWith(p + '  ')) return p + t.slice(p.length + 1);
  return t;
}
// Sustituye el "!" de los comandos escritos en un texto (menú) por el prefijo actual
function aPrefijo(texto) {
  const p = getPrefix();
  if (p === '!' || !texto) return texto;
  return texto.replace(/(^|[\s(])!(?=\S)/g, (_, pre) => pre + p);
}
// Usuario al que se le quitó la exención de stickers baneados (!stickerwarns @usuario on), en todos los grupos
function estaSinProteccion(...userJids) {
  return userJids.some(j => j && stickerSinProteccion[userNum(j)]);
}

function isBotOwner(...userJids) {
  return userJids.some(j => {
    if (!j) return false;
    const num = userNum(j);
    return principalIds.includes(num) || ownerIds.includes(num) || vipIds.includes(num) || tempOwnerVigente(num) || tempVipVigente(num);
  });
}
function addTempVip(jids, ms) {
  for (const j of jids) {
    if (j) tempVips[userNum(j)] = Date.now() + ms;
  }
  saveJSON('tempVips.json', tempVips);
}
function listTempVips() {
  return Object.entries(tempVips)
    .filter(([num]) => tempVipVigente(num))
    .map(([num, hasta]) => ({ num, restanteMs: hasta - Date.now() }));
}
function addTempOwner(jids, ms) {
  for (const j of jids) {
    if (j) tempOwners[userNum(j)] = Date.now() + ms;
  }
  saveJSON('tempOwners.json', tempOwners);
}
function listTempOwners() {
  return Object.entries(tempOwners)
    .filter(([num]) => tempOwnerVigente(num))
    .map(([num, hasta]) => ({ num, restanteMs: hasta - Date.now() }));
}
// Solo asigna la principal si aún no existe. Devuelve true si la asignó.
function activarDuenaPrincipal(...userJids) {
  if (principalIds.length) return false;
  for (const j of userJids) {
    if (j && !principalIds.includes(userNum(j))) principalIds.push(userNum(j));
  }
  saveJSON('principal.json', principalIds);
  return true;
}
function addBotOwner(...userJids) {
  for (const j of userJids) {
    if (!j) continue;
    const num = userNum(j);
    if (!ownerIds.includes(num)) ownerIds.push(num);
  }
  saveJSON('owners.json', ownerIds);
}
function removeBotOwner(...userJids) {
  for (const j of userJids) {
    if (!j) continue;
    const i = ownerIds.indexOf(userNum(j));
    if (i !== -1) ownerIds.splice(i, 1);
  }
  saveJSON('owners.json', ownerIds);
}
function listBotOwners() {
  return [...principalIds, ...ownerIds];
}
function addVip(...userJids) {
  for (const j of userJids) {
    if (!j) continue;
    const num = userNum(j);
    if (!vipIds.includes(num)) vipIds.push(num);
  }
  saveJSON('vips.json', vipIds);
}
function removeVip(...userJids) {
  for (const j of userJids) {
    if (!j) continue;
    const i = vipIds.indexOf(userNum(j));
    if (i !== -1) vipIds.splice(i, 1);
  }
  saveJSON('vips.json', vipIds);
}
function listVips() {
  return [...vipIds];
}
// Privilegios de la dueña principal: la principal y los owners
function esDuenaPrincipal(...userJids) {
  const rol = rolSimulado(...userJids);
  if (rol) return rol === 'owner';
  return userJids.some(j => j && (principalIds.includes(userNum(j)) || ownerIds.includes(userNum(j))));
}
// Solo la dueña original (principal.json), sin contar VIP ni simulación: para proteger su identidad
function esPrincipalVerdadera(...userJids) {
  return userJids.some(j => j && principalIds.includes(userNum(j)));
}
// Como esPrincipalVerdadera, pero respeta el modo simulado (!profile owner|vip)
function esPrincipalReal(...userJids) {
  if (rolSimulado(...userJids)) return false;
  return esPrincipalVerdadera(...userJids);
}
// Rol simulado de la dueña principal durante un !profile: 'owner' o 'vip'. Solo afecta a sus propios números.
const simulaciones = new Map();
function rolSimulado(...userJids) {
  for (const j of userJids) {
    if (j && simulaciones.has(userNum(j))) return simulaciones.get(userNum(j));
  }
  return null;
}
function simularRol(rol, ...userJids) {
  for (const j of userJids) if (j) simulaciones.set(userNum(j), rol);
}
function quitarSimulacion(...userJids) {
  for (const j of userJids) if (j) simulaciones.delete(userNum(j));
}
// Un LID no muestra el número de teléfono: se resuelve para guardar/quitar ambos identificadores.
async function jidsDeUsuario(sock, jid) {
  const jids = [jid];
  if (jid?.endsWith('@lid')) {
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID(jid).catch(() => null);
    if (pn) jids.push(pn);
  }
  return jids;
}

// Baileys cifra solo para el JID de `participant`, así que se manda un relay por dispositivo.
async function relayPrivadoEnGrupo(sock, groupJid, jid, content) {
  const dispositivos = await sock.getUSyncDevices([jid], false, false).then(r => r.map(d => d.jid)).catch(() => []);
  const objetivos = dispositivos.length ? dispositivos : [jid];
  await sock.assertSessions(objetivos);
  for (const objetivo of objetivos) {
    const msg = generateWAMessageFromContent(groupJid, content, { userJid: sock.user.id });
    await sock.relayMessage(groupJid, msg.message, {
      messageId: msg.key.id,
      participant: { jid: objetivo, count: 1 },
    });
    console.log('[RELAY-SOLO]', { groupJid, jid: objetivo, msgId: msg.key.id, tipo: Object.keys(content).join(',') });
  }
}

function getSenderJid(msg) {
  return msg.key.participant || msg.key.remoteJid;
}

// Quita la opción "notime" de los argumentos de un juego (lobby sin límite, solo owners y VIP)
function extraerNotime(args) {
  return {
    args: args.filter(a => a.toLowerCase() !== 'notime'),
    sinTiempo: args.some(a => a.toLowerCase() === 'notime'),
  };
}

function getMentionedJid(msg) {
  return msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || null;
}

function hashToHex(u8) {
  return Buffer.from(u8).toString('hex');
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function downloadStickerBuffer(sticker) {
  const stream = await downloadContentFromMessage(sticker, 'sticker');
  let buffer = Buffer.from([]);
  for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
  return buffer;
}

async function downloadImageBuffer(imageMessage) {
  const stream = await downloadContentFromMessage(imageMessage, 'image');
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Descarga cualquier medio (audio/video/documento/sticker) a un archivo temporal
async function downloadMediaTo(msgMedia, type, outPath) {
  const stream = await downloadContentFromMessage(msgMedia, type);
  const ws = fs.createWriteStream(outPath);
  for await (const chunk of stream) ws.write(chunk);
  await new Promise((res, rej) => { ws.on('finish', res); ws.on('error', rej); ws.end(); });
  return outPath;
}

// Extrae el mensaje citado (con su tipo) de un mensaje recibido
function getQuotedMedia(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.stickerMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
    || null;
  const q = ctx?.quotedMessage;
  if (!q) return null;
  if (q.audioMessage) return { type: 'audio', media: q.audioMessage };
  if (q.videoMessage) return { type: 'video', media: q.videoMessage };
  if (q.documentMessage) return { type: 'document', media: q.documentMessage };
  if (q.stickerMessage) return { type: 'sticker', media: q.stickerMessage };
  if (q.imageMessage) return { type: 'image', media: q.imageMessage };
  return null;
}

// ---------- Stickers con audio (!sa) ----------
const AUDIO_EXT = { 'audio/mpeg': '.mp3', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/aac': '.aac', 'audio/x-wav': '.wav', 'video/mp4': '.mp4' };

function audioExtFromMime(mime) {
  if (!mime) return '.bin';
  const m = String(mime).split(';')[0].trim();
  return AUDIO_EXT[m] || '.bin';
}

module.exports = {
  DATA_DIR, STICKERS_DIR, IMAGES_DIR, PLANTILLAS_DIR, TMP_DIR,
  loadJSON, saveJSON,
  warns, bannedWords, bannedStickers, STICKER_WARN_TEMPLATE, IMAGE_WARN_TEMPLATE, stickerCommands, mutedUsers, triviaWins, triviaStreak,   triviaShield, blockedCmds, blockedCmdMsgs, stickerWarnsOff, stickerSinProteccion, estaSinProteccion, groupBannedWords, groupBanStrikes,
  activeGames, pendingTrivia,
  sleep, shuffle, normalizeText, squashText, levenshtein, contieneBaneada, parsearPalabraBaneada, userNum, isSenderAdmin, comunidadDe, comunidadCacheada, getPrefix, setPrefix, getBotName, setBotName, esComando, quitarPrefijo, aPrefijo, isBotOwner, addBotOwner, removeBotOwner, listBotOwners, addTempOwner, listTempOwners, addTempVip, listTempVips, addVip, removeVip, listVips, esDuenaPrincipal, esPrincipalReal, esPrincipalVerdadera, simularRol, quitarSimulacion, activarDuenaPrincipal, jidsDeUsuario,
  getSenderJid, extraerNotime, getMentionedJid, hashToHex, sha256Hex, downloadStickerBuffer, downloadImageBuffer, relayPrivadoEnGrupo, normalizarComando,
  downloadMediaTo, getQuotedMedia, audioExtFromMime,
  construirAIRich, enviarAIRich,
};

// ---------- AIRich / HTML (tarjetas interactivas) ----------
// Construye el payload richResponseMessage con un documento HTML (GenAIaeacdsnwHtmlPrimitive).
// Nota: WhatsApp firma botMetadata.verificationMetadata en su servidor; un bot normal no puede
// generarlo, así que el envío puede ser ignorado o rechazado. El helper cae a texto si falla.
function construirAIRich({ titulo = 'Tarjeta', html, responseId }) {
  const id = responseId || crypto.randomUUID();
  return {
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2,
      botMetadata: {
        messageDisclaimerText: titulo,
        richResponseSourcesMetadata: {},
        botResponseID: id,
      },
    },
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          submessages: [{ messageType: 2, messageText: titulo }],
          unifiedResponse: {
            data: {
              response_id: id,
              sections: [{
                view_model: {
                  primitive: {
                    __typename: 'GenAIaeacdsnwHtmlPrimitive',
                    payload: html,
                    trusted_sources: [],
                  },
                  __typename: 'GenAISingleLayoutViewModel',
                },
              }],
            },
          },
        },
        contextInfo: {
          forwardingScore: 1,
          isForwarded: true,
          forwardOrigin: 4,
        },
      },
    },
  };
}

async function enviarAIRich(sock, jid, { titulo, html, fallback, quoted } = {}) {
  const payload = construirAIRich({ titulo, html });
  try {
    await sock.relayMessage(jid, payload, {});
    return true;
  } catch (e) {
    console.error('[AIRICH]', e.message);
    if (fallback) {
      await sock.sendMessage(jid, { text: fallback }, quoted ? { quoted } : {}).catch(() => {});
    }
    return false;
  }
}

module.exports.relayPrivadoEnGrupo = async (sock, groupJid, jid, content) => {
  const meta = await sock.groupMetadata(groupJid);
  const meId = meta.addressingMode === 'lid' ? sock.user.lid : sock.user.id;
  const contenido = content;
  const m = generateWAMessageFromContent(groupJid, contenido, { userJid: meId });
  const base = proto.Message.encode(m.message).finish();
  const pad = 1 + Math.floor(Math.random() * 15);
  const datos = Buffer.concat([Buffer.from(base), Buffer.alloc(pad, pad)]);
  const dispositivos = [...new Set([jid, ...(await sock.getUSyncDevices([jid], false, false).then(r => r.map(d => d.jid)).catch(() => [])), ...(await sock.getUSyncDevices([jid], true, true).then(r => r.map(d => d.jid)).catch(() => []))])];
  for (const d of dispositivos) {
    await sock.assertSessions([d]);
    const enc = await sock.signalRepository.encryptMessage({ jid: d, data: datos });
    await sock.sendNode({ tag: 'message', attrs: { id: m.key.id, to: groupJid, type: 'text', participant: d, addressing_mode: meta.addressingMode || 'pn' }, content: [{ tag: 'enc', attrs: { v: '2', type: enc.type, count: '1' }, content: enc.ciphertext }] });
  }
};
