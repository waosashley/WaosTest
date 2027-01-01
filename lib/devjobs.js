const fs = require('fs');
const path = require('path');
const U = require('./utils');

// Canal de laboratorio para puebas de calidad de !img2 (temporal): alta la duena desde el servidor.
// data/devjobs/pendientes/*.json → { chat, imagenes:[{archivo, caption}], texto?, capturar: true|'archivo.png', ack: 'archivo.resp.json' }
// capturar: guarda la PRÓXIMA imagen que llegue a ese chat en la ruta dada y contesta por el ack.
const CARPETA = path.join(U.DATA_DIR, 'devjobs');
const PENDIENTES = path.join(CARPETA, 'pendientes'), HECHOS = path.join(CARPETA, 'hechos');
for (const d of [PENDIENTES, HECHOS]) fs.mkdirSync(d, { recursive: true });

let sockDe = null, capturas = new Map(); // chat → { archivo, resolve }
let trabajando = false;

function preparar(obtenerSock) {
  sockDe = obtenerSock;
  setInterval(() => {
    if (trabajando) return;
    const trabajo = fs.readdirSync(PENDIENTES).filter(f => f.endsWith('.json')).sort()[0];
    if (!trabajo) return;
    trabajando = true;
    const origen = path.join(PENDIENTES, trabajo);
    const destino = path.join(HECHOS, trabajo);
    try { fs.renameSync(origen, destino); } catch { trabajando = false; return; }
    procesar(destino).catch(e => { console.error('[DEVJOB]', e.message); fs.appendFileSync(destino + '.err', e.message + '\n'); })
      .finally(() => { trabajando = false; });
  }, 4000).unref();
}

async function procesar(trabajo) {
  const job = JSON.parse(fs.readFileSync(trabajo, 'utf8'));
  const sock = sockDe?.();
  if (!sock?.user) throw new Error('bot sin conexión');

  if (job.capturar) {
    const jid = await resolverChat(job.chat, sock);
    const resultado = await new Promise(resolve => {
      capturas.set(jid, { archivo: job.capturar === true ? `captura-${Date.now()}.png` : job.capturar, resolve });
      setTimeout(() => { if (capturas.delete(jid)) resolve(null); }, 10 * 60 * 1000).unref();
    });
    return responderAck(job, resultado ? { ok: true, archivo: resultado } : { ok: false, error: 'nadie mandó imagen en 10 minutos' });
  }

  if (job.imagenes?.length) {
    for (const img of job.imagenes) {
      const buffer = fs.readFileSync(img.archivo);
      await sock.sendMessage(job.chat, { image: buffer, caption: img.caption }, { quoted: img.quoted || undefined });
    }
  }
  if (job.texto) await sock.sendMessage(job.chat, { text: job.texto });
  return responderAck(job, { ok: true, enviadas: job.imagenes?.length || 0 });
}

async function resolverChat(alias, sock) {
  if (alias.includes('@g.us') || alias.includes('@s.whatsapp.net')) return alias;
  const grupos = await sock.groupFetchAllParticipating().catch(() => ({}));
  const hit = Object.values(grupos).find(g => (g.subject || '').toLowerCase() === String(alias).toLowerCase());
  if (!hit) throw new Error(`no encuentro un grupo llamado "${alias}"`);
  return hit.id;
}

function responderAck(job, datos) {
  if (!job.ack) return;
  try { fs.writeFileSync(job.ack, JSON.stringify(datos)); } catch (e) { console.error('[DEVJOB-ACK]', e.message); }
}

// Gancho que index.js llama por cada mensaje entrante: ¿alguien está esperando capturar una imagen aquí?
function verMensaje(msg, jid) {
  const esperando = capturas.get(jid);
  if (!esperando) return;
  const media = msg.message?.imageMessage
    || msg.message?.viewOnceMessageV2?.message?.imageMessage
    || msg.message?.ephemeralMessage?.message?.imageMessage;
  if (!media?.mediaKey?.length) return;
  capturas.delete(jid);
  const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
  (async () => {
    const stream = await downloadContentFromMessage(media, 'image');
    const partes = [];
    for await (const parte of stream) partes.push(parte);
    const buffer = Buffer.concat(partes);
    const destino = path.join(CARPETA, esperando.archivo);
    fs.writeFileSync(destino, buffer);
    esperando.resolve(destino);
  })().catch(e => { console.error('[DEVJOB-CAPTURA]', e.message); esperando.resolve(null); });
}

module.exports = { preparar, verMensaje, CARPETA };
