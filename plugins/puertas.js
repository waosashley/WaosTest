const U = require('../lib/utils');
const P = require('../lib/puertas');

const USO_OWNER = 'Uso (owners y VIP):\n*!puertas add positivo <texto> [1|2]*\n*!puertas add negativo <texto> <1|2>*\n*!puertas list [positivo|negativo]*\n*!puertas resumen*\n*!puertas test <número>*\n*!puertas del <número>*\n*!puertas stop*';

module.exports = {
  name: 'puertas',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    const esOwner = U.isBotOwner(senderJid, senderPn);

    if (!sub || /^\d+$/.test(sub) || (!['add', 'list', 'test', 'del', 'stop'].includes(sub) && !esOwner)) {
      if (sub && !/^\d+$/.test(sub)) return reply({ text: `Uso: *!puertas [meta]* (1 a ${P.PUNTOS_MAX}, por defecto ${P.PUNTOS_DEFAULT}).` });
      if (sub && (Number(sub) < 1 || Number(sub) > P.PUNTOS_MAX)) return reply({ text: `La meta debe estar entre 1 y ${P.PUNTOS_MAX}. Uso: !puertas [meta]` });
      const meta = sub ? Number(sub) : P.PUNTOS_DEFAULT;
      const r = await P.unirOCrear(sock, groupJid, senderJid, meta);
      if (r.error) return reply({ text: r.error });
      if (r.creada) return reply({ text: `🚪 *Puertas*: partida abierta, meta ${meta} vidas. Otro jugador escribe *!puertas* para entrar y empezar.`, mentions: [senderJid] });
      return;
    }

    if (!esOwner) return reply({ text: '🔒 Solo owners y VIP pueden usar este subcomando.' });

    if (sub === 'resumen') {
      const lista = P.listar();
      const pos = lista.filter(s => s.tipo === 'positivo').length;
      const neg = lista.length - pos;
      return reply({ text: `📊 *Resumen de puertas*\n\n🟢 Positivas: ${pos}\n🔴 Negativas: ${neg}\nTotal: ${lista.length}` });
    }

    if (sub === 'add') {
      const r = P.parsearAdd(args.slice(1));
      if (r.error) return reply({ text: `${r.error}\n\n${USO_OWNER}` });
      const q = U.getQuotedMedia(msg);
      if (q && !['audio', 'image', 'video', 'sticker'].includes(q.type)) return reply({ text: '❌ Solo puedo guardar audio, imagen, vídeo o sticker.' });
      const media = q ? await P.guardarMedia(q).catch(e => { console.error('[PUERTAS MEDIA]', e); return null; }) : null;
      if (q && !media) return reply({ text: '❌ No pude descargar el archivo citado.' });
      const id = P.agregar(r.tipo, r.texto, r.vidas, media);
      return reply({ text: `✅ Situación #${id} (${r.tipo}, ${r.vidas} vida${r.vidas > 1 ? 's' : ''}) guardada.` });
    }

    if (sub === 'list') {
      const filtro = (args[1] || '').toLowerCase();
      const tipoFiltro = ['positivo', 'positivos', 'positiva', 'positivas'].includes(filtro) ? 'positivo'
        : ['negativo', 'negativos', 'negativa', 'negativas'].includes(filtro) ? 'negativo' : null;
      if (filtro && !tipoFiltro) return reply({ text: 'Uso: *!puertas list* · *!puertas list positivo* · *!puertas list negativo*' });
      const lista = P.listar();
      if (!lista.length) return reply({ text: 'ℹ️ No hay situaciones guardadas.' });
      const positivas = lista.filter(s => s.tipo === 'positivo');
      const negativas = lista.filter(s => s.tipo === 'negativo');
      const MEDIA = { audio: '🎵', image: '🖼️', video: '🎬', sticker: '🏷️' };
      const linea = (s) => {
        const signo = s.tipo === 'positivo' ? '+' : '−';
        const medio = s.media ? `  ${MEDIA[s.media.tipo] || '📎'}` : '';
        return `│ *#${s.id}* ${s.texto}\n│    ${signo}${s.vidas} ${s.vidas === 1 ? 'vida' : 'vidas'}${medio}`;
      };
      const bloque = (titulo, items) => {
        const cuerpo = items.length ? items.map(linea).join('\n│\n') : '│ (ninguna)';
        return `┏━ ${titulo} (${items.length}) ━━━━━━━━\n${cuerpo}\n┗━━━━━━━━━━━━━━━━━━━━`;
      };
      if (tipoFiltro === 'positivo') {
        return reply({ text: ['🚪 *SITUACIONES POSITIVAS*', '', bloque('🟢 POSITIVAS', positivas)].join('\n') });
      }
      if (tipoFiltro === 'negativo') {
        return reply({ text: ['🚪 *SITUACIONES NEGATIVAS*', '', bloque('🔴 NEGATIVAS', negativas)].join('\n') });
      }
      const texto = [
        '🚪 *SITUACIONES DE PUERTAS*',
        `Total: ${lista.length} · 🟢 ${positivas.length} · 🔴 ${negativas.length}`,
        '',
        bloque('🟢 POSITIVAS', positivas),
        '',
        bloque('🔴 NEGATIVAS', negativas),
      ].join('\n');
      return reply({ text: texto });
    }

    if (sub === 'test') {
      const id = Number(args[1]);
      const situacion = Number.isInteger(id) ? P.obtener(id) : null;
      if (!situacion) return reply({ text: 'Uso: !puertas test <número de la lista>' });
      return P.previsualizar(sock, groupJid, situacion, msg);
    }

    if (sub === 'del') {
      const id = Number(args[1]);
      if (!Number.isInteger(id) || !P.quitar(id)) return reply({ text: 'Uso: !puertas del <número de la lista>' });
      return reply({ text: `🗑️ Situación #${id} eliminada.` });
    }

    if (sub === 'stop') {
      if (!P.activa(groupJid)) return reply({ text: 'No hay partida de puertas activa.' });
      P.detener(groupJid);
      return reply({ text: '🛑 Partida detenida.' });
    }

    return reply({ text: USO_OWNER });
  },
};
