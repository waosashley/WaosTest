const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const fs = require('fs');
const path = require('path');
const U = require('./utils');

// Fotos, vídeos y audios de una sola vista de cualquiera, para !view y los citados de !s/!sa/etc.
// Viven en DISCO (DATA_DIR/viewonce) durante CADUCA_MS; la limpieza barra la carpeta cada CADUCA_MS.
// Si una descarga falló al llegar (servidor lento, etc.), queda el descriptor para reintentarla al pedirla.
const CADUCA_MS = 24 * 60 * 60 * 1000, MAX_BYTES = 25 * 1024 * 1024, MAX_INDICE = 2000;
const CAJAS = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
const MEDIOS = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio' };
const CARPETA = path.join(U.DATA_DIR, 'viewonce');
fs.mkdirSync(CARPETA, { recursive: true });

// entrada del índice en memoria: { hasta, meta: {tipo, mimetype}|null, pendiente, descargar, guardando: Promise }
const guardados = new Map();

const seguro = id => String(id).replace(/[^A-Za-z0-9_.-]/g, '_');
const rutaBin = id => path.join(CARPETA, `${seguro(id)}.bin`);
const rutaMeta = id => path.join(CARPETA, `${seguro(id)}.json`);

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

function guardarDisco(id, { tipo, mimetype, buffer }, hasta) {
  return Promise.all([
    fs.promises.writeFile(rutaBin(id), buffer),
    fs.promises.writeFile(rutaMeta(id), JSON.stringify({ tipo, mimetype, hasta })),
  ]).catch(e => console.error('[VIEW-DISCO]', id?.slice?.(0, 12), e.message));
}

// yo: las identidades de la cuenta del subbot (los suyos se guardaban antes; ahora solo entra lo recibido)
function registrar(msg, { yo = null, descargar = bajar } = {}) {
  const k = msg.key;
  if (k.fromMe) return false;
  const v = unaVez(msg.message);
  if (!v?.media.mediaKey?.length || Number(v.media.fileLength || 0) > MAX_BYTES) return false;
  const id = k.id, hasta = Date.now() + CADUCA_MS;
  const e = { hasta, meta: null, pendiente: v, descargar };
  e.guardando = descargar(v).then(r => {
    if (!r?.buffer?.length) return;
    e.meta = { tipo: r.tipo, mimetype: r.mimetype };
    e.pendiente = null;
    return guardarDisco(id, r, hasta);
  }).catch(er => console.error('[VIEW]', er.message));
  guardados.set(id, e);
  while (guardados.size > MAX_INDICE) guardados.delete(guardados.keys().next().value);
  return true;
}

// Barrido: caduca las entradas vencidas del índice y borra de la carpeta los archivos con más de CADUCA_MS
function barrer(ahora = Date.now()) {
  for (const [id, e] of guardados) if (e.hasta < ahora) guardados.delete(id);
  try {
    for (const f of fs.readdirSync(CARPETA)) {
      const p = path.join(CARPETA, f);
      try { if (fs.statSync(p).mtimeMs < ahora - CADUCA_MS) fs.rmSync(p, { force: true }); }
      catch (err) { if (err.code !== 'ENOENT') console.error('[VIEW-LIMPIEZA]', err.message); }
    }
  } catch (err) { console.error('[VIEW-LIMPIEZA]', err.message); }
}
barrer();
setInterval(barrer, CADUCA_MS).unref();

// Para las pruebas: vacía el índice en memoria sin tocar el disco (simula un reinicio)
function reiniciarIndice() { guardados.clear(); }

// El contenido completo: { tipo, mimetype, buffer } | null. Tira del disco; reintenta descargas fallidas.
async function contenido(id, ahora = Date.now()) {
  if (!id) return null;
  let e = guardados.get(id);
  if (!e) {
    // recuperarlo del disco (el bot se reinició desde que llegó el mensaje)
    try {
      const meta = JSON.parse(fs.readFileSync(rutaMeta(id), 'utf8'));
      if (!meta.hasta || meta.hasta < ahora) { [rutaBin(id), rutaMeta(id)].forEach(p => fs.rmSync(p, { force: true })); return null; }
      e = { hasta: meta.hasta, meta: { tipo: meta.tipo, mimetype: meta.mimetype }, pendiente: null, guardando: Promise.resolve() };
      guardados.set(id, e);
    } catch { return null; }
  }
  await e.guardando.catch(() => {});
  if (e.meta) {
    try { return { ...e.meta, buffer: await fs.promises.readFile(rutaBin(id)) }; }
    catch (err) { if (err.code !== 'ENOENT') console.error('[VIEW-LEER]', err.message); }
  }
  // nunca se descargó (falló al llegar) o el bin se perdió: un intento con el descriptor guardado
  if (e.pendiente) {
    const r = await e.descargar(e.pendiente).catch(err => { console.error('[VIEW-REINTENTO]', err.message); return null; });
    if (r?.buffer?.length) {
      e.meta = { tipo: r.tipo, mimetype: r.mimetype };
      e.pendiente = null;
      guardarDisco(id, r, e.hasta);
      return { ...e.meta, buffer: r.buffer };
    }
  }
  return null;
}

// El media de un CITADO de una sola vista: caché/dis primero; null si no es view-once o ya no está.
async function deCitado(ctx) {
  if (!ctx) return null;
  // La caché manda: aunque la cita llegue desenvuelta (WhatsApp la usa como imageMessage normal),
  // si el id matchea algo de una sola vista guardado, lo entregamos desde el disco
  if (ctx.stanzaId) {
    const c = await contenido(ctx.stanzaId).catch(() => null);
    if (c) return c;
  }
  const v = unaVez(ctx.quotedMessage);
  if (!v) return null;
  return bajar(v).catch(e => { console.error('[VIEW-CITADO]', e.message); return null; });
}

module.exports = { registrar, contenido, reiniciarIndice, barrer, unaVez, contexto, deCitado };

// El contextInfo del mensaje, donde esté (cita de texto, sticker, documento…)
function contexto(msg) {
  return msg.message?.extendedTextMessage?.contextInfo
    || msg.message?.stickerMessage?.contextInfo
    || msg.message?.audioStickerMessage?.message?.stickerMessage?.contextInfo
    || msg.message?.documentMessage?.contextInfo
    || null;
}
