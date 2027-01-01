const U = require('../lib/utils');
const RW = require('../lib/runware-img');

// !img: dibuja con NoobAI-XL (anime, estilo Illustrious) vía Runware.
// El texto libre va por DeepSeek para volverse tags Danbooru. Límite diario por persona.
const ARCHIVO_USO = 'img-uso.json';
const MAX_AL_DIA = 12;
const diaHoy = () => new Date().toISOString().slice(0, 10);
const numeroDe = jid => String(jid || '').split(':')[0].split('@')[0];

function usadosDelDia(estados, numero) {
  return estados[diaHoy()]?.[numero] || 0;
}

function contar(estados, numero, suma) {
  const d = diaHoy();
  estados[d] = estados[d] || {};
  estados[d][numero] = (estados[d][numero] || 0) + suma;
  for (const k of Object.keys(estados)) if (k !== d) delete estados[k]; // solo vive el día de hoy
  U.saveJSON(ARCHIVO_USO, estados);
}

const USO = `🎨 *!img <descripción>* — dibujo lo que me pidas (estilo anime).\nEjemplo: _!img chica de pelo rosa con suéter oversized en un café_\nMáximo ${MAX_AL_DIA} dibujos por día.`;

module.exports = {
  name: 'img',
  aliases: ['dibuja', 'dibujar'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, isOwner, args, reply }) => {
    if (!RW.TIENE_CLAVE()) return reply({ text: '⚙️ Estoy sin llave de dibujo (RUNWARE_API_KEY). Avisa a la dueña.' });

    const descripcion = (args || []).join(' ').trim();
    if (!descripcion) return reply({ text: USO });

    const estados = U.loadJSON(ARCHIVO_USO, {});
    const numero = numeroDe(senderJid);
    if (!isOwner && usadosDelDia(estados, numero) >= MAX_AL_DIA) {
      return reply({ text: `🎉 Llegaste a los ${MAX_AL_DIA} dibujos de hoy. Mañana tienes más.` });
    }

    await sock.sendPresenceUpdate('composing', groupJid).catch(() => {});
    try {
      const tags = await RW.aTags(descripcion);
      const { buffer, precioCreditos } = await RW.generar(`${tags}, ${RW.CLAVE_CALIDAD}`);
      contar(estados, numero, 1);
      const costo = precioCreditos != null ? ` · 💳 ${Number(precioCreditos).toFixed(3)}` : '';
      return reply({ image: buffer, caption: `🎨 ${tags}${costo}` });
    } catch (e) {
      console.error('[IMG]', e.message);
      const sinCredito = /sin créditos/.test(e.message);
      return reply({ text: sinCredito
        ? '💸 Me quedé sin créditos de dibujo. Que la dueña recargue en my.runware.ai/wallet.'
        : `❌ No pude dibujarlo: ${String(e.message).slice(0, 120)}` });
    }
  },
};
