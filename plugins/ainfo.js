const U = require('../lib/utils');
const G = require('../lib/gacha');

const USO = 'Uso: *!ainfo (fuente)*\nEj: *!ainfo Cowboy Bebop*';
const MEDALLAS = ['🥇', '🥈', '🥉'];

// Lista los personajes del grupo de una misma fuente (obra o serie), del mayor valor al menor.
module.exports = {
  name: 'ainfo',
  public: true,
  run: async ({ groupJid, senderJid, args, reply }) => {
    if (!G.puedeUsar(groupJid, senderJid)) return;
    const fuente = (args || []).join(' ').trim();
    if (!fuente) return reply({ text: USO });

    const q = U.normalizeText(fuente).trim();
    const lista = G.listar(groupJid)
      .filter(p => U.normalizeText(p.fuente || '').trim() === q)
      .sort((a, b) => b.valor - a.valor);
    if (!lista.length) return reply({ text: `❌ No hay personajes de *${fuente}* en este grupo.` });

    const filas = lista.map((p, i) => {
      const pos = MEDALLAS[i] || `${i + 1}.`;
      const dueno = p.duenoJid ? ` · 👤 @${U.userNum(p.duenoJid)}` : ' · Libre';
      return `${pos} *${p.nombre}* · ${p.valor}${dueno}`;
    });
    const mentions = lista.filter(p => p.duenoJid).map(p => p.duenoJid);
    return reply({
      text: `📺 *${lista[0].fuente}* (${lista.length})\n\n${filas.join('\n')}`,
      mentions,
    });
  },
};
