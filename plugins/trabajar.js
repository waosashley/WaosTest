const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

const TRABAJOS = [
  'repartió pizzas', 'arregló una bicicleta', 'vendió limonada', 'cuidó un jardín',
  'dio clases particulares', 'lavó coches', 'animó una fiesta como DJ',
];

module.exports = {
  name: 'trabajar',
  public: true,
  aliases: ['work'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoTrabajo, E.TRABAJO_MS);
    if (espera > 0) return reply({ text: `😴 Estás cansado. Puedes volver a trabajar en ${E.formatoTiempo(espera)}.` });
    const ganancia = E.aleatorio(E.TRABAJO_MIN, E.TRABAJO_MAX);
    const trabajo = TRABAJOS[E.aleatorio(0, TRABAJOS.length - 1)];
    E.guardarPerfil(groupJid, senderJid, { saldo: p.saldo + ganancia, ultimoTrabajo: Date.now() });
    return reply({ text: `💼 ${msg.pushName || 'Tú'} ${trabajo} y ganaste *${ganancia}* monedas.` });
  },
};
