// !stickeranimado <texto?/reply imagen> — stickers .was animados (Lottie) con estilo epic.
// 100% local: usa el formato Lottie-WAS de WhatsApp con trust-tokens oficiales embebidos.
//
// Flujo:
//   1) !stickeranimado            → con imagen citada o pendiente, genera sticker estilo aleatorio
//   2) !stickeranimado latido     → elige el estilo (latido/girar/zoom/presto)
// Respeta TTL de 10 min por usuario y guarda el estilo que pidió (pattern menú-lista evitado para rapidez).
const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const U = require('../lib/utils');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const { buildWas } = require('../lib/was-builder.js');

const DIR_STYLES = path.join(__dirname, '..', 'lib', 'lottie-was', 'styles');
const STYLES = ['latido', 'girar', 'zoom', 'presto'];
const TTL = 10 * 60 * 1000;

// pendiente: clave chat:user -> { imagenBuffer, ts }
const pendientes = new Map();

function pendienteVigente(clave) {
  const p = pendientes.get(clave);
  if (!p || Date.now() - p.ts > TTL) { pendientes.delete(clave); return null; }
  return p;
}

// busca recursivamente {stickerMessage|imageMessage|lottieStickerMessage} en cualquier envoltorio
function buscarMedia(obj, profundidad = 0) {
  if (!obj || typeof obj !== 'object' || profundidad > 6) return null;
  if (obj.imageMessage) return { media: obj.imageMessage, tipo: 'image' };
  if (obj.stickerMessage) return { media: obj.stickerMessage, tipo: 'sticker' };
  for (const k of Object.keys(obj)) {
    if (['contextInfo'].includes(k)) continue;
    const hallado = buscarMedia(obj[k], profundidad + 1);
    if (hallado) return hallado;
  }
  return null;
}

async function extraerImagen(msg) {
  const m = msg.message;
  const propio = buscarMedia(m);
  if (propio) {
    const stream = await downloadContentFromMessage(propio.media, propio.tipo);
    const trozos = [];
    for await (const t of stream) trozos.push(t);
    return Buffer.concat(trozos);
  }
  // citado: puede venir wrapped en lottieStickerMessage/waLiteSticker/etc.
  const citado = m?.extendedTextMessage?.contextInfo?.quotedMessage;
  const hallado = buscarMedia(citado);
  if (hallado) {
    const stream = await downloadContentFromMessage(hallado.media, hallado.tipo);
    const trozos = [];
    for await (const t of stream) trozos.push(t);
    return Buffer.concat(trozos);
  }
  return null;
}

module.exports = {
  name: 'stickeranimado',
  aliases: ['animado', 'was'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const texto = args.join(' ').toLowerCase().trim();
    const clave = `${groupJid}:${senderJid}`;

    // estilo pedido o aleatorio
    let estilo = STYLES.find(s => texto.includes(s)) || null;
    if (texto.includes('corazon') || texto.includes('beat')) estilo = 'latido';
    if (texto.includes('spin') || texto.includes('rotation')) estilo = 'girar';
    if (texto.includes('bounce')) estilo = 'zoom';

    // CLONAR / ANALIZAR sticker .was citado (del premium WhatsApp Plus)
    if (texto.includes('clonar') || texto.includes('analizar') || texto.includes('info')) {
      const hallado = buscarMedia(msg.message?.extendedTextMessage?.contextInfo?.quotedMessage);
      if (!hallado) return reply({ text: '⚠️ Cita un sticker animado para analizarlo/clonarlo.' });
      const stream = await downloadContentFromMessage(hallado.media, hallado.tipo);
      const trozos = [];
      for await (const t of stream) trozos.push(t);
      const buf = Buffer.concat(trozos);
      try {
        const AdmZip = require('adm-zip');
        const zip = new AdmZip(buf);
        const entries = zip.getEntries().map(e => ({ n: e.entryName, b: e.header.size }));
        const aj = zip.readFile('animation/animation.json');
        const animJson = JSON.parse(aj.toString('utf8'));
        fs.writeFileSync('/tmp/was_cloned_animation.json', JSON.stringify(animJson, null, 1));
        fs.writeFileSync('/tmp/was_cloned_sticker.was', buf);   // para estudio
        const trust = zip.readFile('animation/animation.json.trust_token').toString('utf8').slice(0, 60);
        let meta = '(sin metadata)';
        try { meta = zip.readFile('animation/animation.json.overridden_metadata').toString('utf8').slice(0, 110); } catch (_) {}
        return reply({ text:
`🔍 *Análisis del sticker citado*
- Archivos: ${entries.map(e => e.n.split('/').pop() + '(' + e.b + ')').join(', ')}
- Animación: fr=${animJson.fr} op=${animJson.op} layers=${(animJson.layers || []).length}
- Trust: ${trust}…
- Metadata: ${meta}…

Guardado para comparación interna.` });
      } catch (e) {
        return reply({ text: `⚠️ No parecía un .was válido (${String(e.message || e).slice(0, 80)}).` });
      }
    }

    // 1) imagen citada o pegada directamente
    let imagen = await extraerImagen(msg);

    // 2) sino: imagen en pendiente (de un mensaje previo)
    if (!imagen) {
      const p = pendienteVigente(clave);
      if (p) imagen = p.buffer;
    }

    if (!imagen) {
      // sin imagen aún: pedir y marcar pendiente
      pendientes.set(clave, { ts: Date.now() });
      return reply({ text:
`🎨 *Sticker animado*
Uso:
• *!stickeranimado* — respondiendo a una imagen/foto (o pégala primero)
• *!stickeranimado latido* — estilo corazón
• *!stickeranimado girar* — giro 720°
• *!stickeranimado zoom* — rebote
• *!stickeranimado presto* — girar suave (estilo chomp original)

Estilos: ${STYLES.join(', ')}.` });
    }

    if (!estilo) estilo = STYLES[Math.floor(Math.random() * STYLES.length)];

    try {
      await reply({ text: `🎨 Animando en estilo *${estilo}*…` });
      const out = path.join(U.TMP_DIR, `was_${randomBytes(5).toString('hex')}.was`);
      const styleDir = path.join(DIR_STYLES, estilo);
      await buildWas({
        baseFolder: styleDir,
        buffer: imagen,
        mime: 'image/jpeg',
        output: out,
        metadata: { 'sticker-pack-id': 'ashley-waos-alpha', 'sticker-pack-name': 'Ashley WAOS', 'sticker-pack-publisher': 'Ashley_WAOS', 'emojis': ['🎨', '🤖', '✨'], 'is-from-user-created-pack': 1 },
        tplJwtAnim: fs.readFileSync(path.join(styleDir, 'animation', 'animation.json.trust_token'), 'utf8'),
        tplJwtSec: fs.readFileSync(path.join(styleDir, 'animation', 'animation_secondary.json.trust_token'), 'utf8'),
      });
      const sticker = await fs.promises.readFile(out);
      fs.rmSync(out, { force: true });
      await sock.sendMessage(groupJid, {
        sticker,
        mimetype: 'application/was',
        isLottie: true,
        isAnimated: true,
      }, { quoted: msg });
    } catch (e) {
      console.error('[STICKERANIM]', e.message);
      return reply({ text: `❌ No pude animar la imagen: ${String(e.message || e).slice(0, 130)}` });
    }
  },
};
