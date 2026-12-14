const U = require('../lib/utils');
const E = require('../lib/economy');
const F = require('../lib/frases');

const ALMACEN = F.crearAlmacen('slut', ['exito', 'fallo']);

const EXITOS = [
  'Cerraste un encargo peligroso en la madrugada sin que nadie te viera: *{m}* monedas.',
  'Hiciste una entrega urgente cruzando la ciudad de noche: *{m}* monedas.',
  'Cubriste un turno nocturno de alto riesgo y te pagaron *{m}* monedas.',
];

const FALLOS = [
  'El encargo salió mal y tuviste que pagar a un abogado: perdiste *{m}* monedas.',
  'Te estafaron en el trato y perdiste *{m}* monedas.',
];

const SIN_DINERO = 'Quisiste aceptar un encargo arriesgado, pero no tienes nada que perder... ni ganar.';

const plantilla = lista => lista[E.aleatorio(0, lista.length - 1)];

module.exports = {
  name: 'slut',
  public: true,
  run: async ({ groupJid, senderJid, senderPn, msg, args, reply }) => {
    if (await F.gestionar(ALMACEN, args, senderJid, senderPn, reply)) return;
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoArriesgado, E.ARRIESGADO_MS);
    if (espera > 0) return reply({ text: `🕒 Aún te recuperas del último encargo. Vuelve en ${E.formatoTiempo(espera)}.` });

    const ahora = { ultimoArriesgado: Date.now() };
    if (Math.random() < 0.5) {
      const ganancia = E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX);
      E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet + ganancia });
      return reply({ text: `⚠️ ${F.conMonedas(ALMACEN.elegir('exito', EXITOS), ganancia)}` });
    }
    if (p.wallet <= 0) {
      E.guardarPerfil(groupJid, senderJid, ahora);
      return reply({ text: `⚠️ ${SIN_DINERO}` });
    }
    const perdida = Math.min(p.wallet, E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX));
    E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet - perdida });
    return reply({ text: `⚠️ ${F.conMonedas(ALMACEN.elegir('fallo', FALLOS), perdida)}` });
  },
};
