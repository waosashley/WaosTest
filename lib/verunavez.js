const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');

// Fotos, vídeos y audios de una sola vista de la dueña principal, y de nadie más: los de otras personas ni se descargan.
// Viven solo en memoria: los últimos MAXIMO, durante una hora.
const MAXIMO = 5, CADUCA_MS = 60 * 60 * 1000, MAX_BYTES = 25 * 1024 * 1024;
const CAJAS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const MEDIOS = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio' };
const guardados = new Map(); // id del mensaje → { hasta, listo: Promise<{ tipo, mimetype, buffer } | null> }

function unaVez(mensaje) {
  let m = mensaje, caja = false;
  for (let c; m && (c = CAJAS.find(x => m[x])); m = m[c].message) caja ||= c.startsWith('viewOnce');
  const k = Object.keys(MEDIOS).find(x => m?.[x]);
  return k && (caja || m[k].viewOnce) ? { tipo: MEDIOS[k], media: m[k] } : null;
}

async function bajar({ tipo, media }) {
  const partes = [];
  let total = 0;
  for await (const parte of await downloadContentFromMessage(media, tipo)) {
    if ((total += parte.length) > MAX_BYTES) return null;
    partes.push(parte);
  }
  return { tipo, mimetype: media.mimetype, buffer: Buffer.concat(partes) };
}

// En grupos el autor es participant; en privado, el propio chat
const autor = k => (k.remoteJid?.endsWith('@g.us') ? [k.participant, k.participantAlt] : [k.remoteJid, k.remoteJidAlt]);

// yo: las identidades de la cuenta, solo en el subbot. Ahí «enviado por mí» lo escribió la persona desde su teléfono.
function registrar(msg, { yo = null, descargar = bajar } = {}) {
  const k = msg.key;
  if (yo ? !k.fromMe || !U.esPrincipalVerdadera(...yo) : k.fromMe || !U.esPrincipalVerdadera(...autor(k))) return false;
  const v = unaVez(msg.message);
  if (!v?.media.mediaKey?.length || Number(v.media.fileLength || 0) > MAX_BYTES) return false;
  const listo = descargar(v).catch(e => { console.error('[VIEW]', e.message); return null; });
  guardados.set(k.id, { hasta: Date.now() + CADUCA_MS, listo });
  setTimeout(() => guardados.delete(k.id), CADUCA_MS).unref();
  while (guardados.size > MAXIMO) guardados.delete(guardados.keys().next().value);
  return true;
}

async function buscar(id) {
  const g = guardados.get(id);
  return g && g.hasta > Date.now() ? g.listo : null;
}

module.exports = { registrar, buscar, unaVez };
