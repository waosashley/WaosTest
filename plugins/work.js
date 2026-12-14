const E = require('../lib/economy');
const F = require('../lib/frases');

const ALMACEN = F.crearAlmacen('work', ['trabajo']);

// {m} = monedas ganadas
const TRABAJOS = [
  'Repartiste pizzas toda la tarde y te dieron propina: *{m}* monedas.',
  'Arreglaste una bicicleta oxidada a un vecino y te pagó *{m}* monedas.',
  'Vendiste limonada en la esquina en pleno calor: *{m}* monedas.',
  'Diste clases particulares de matemáticas: ganaste *{m}* monedas.',
  'Lavaste coches bajo el sol y reuniste *{m}* monedas.',
  'Animaste una fiesta de cumpleaños como DJ y cobraste *{m}* monedas.',
  'Programaste una página web para una panadería: *{m}* monedas.',
  'Paseaste a seis perros a la vez en el parque: *{m}* monedas.',
  'Hiciste de mesero en una boda y te dieron *{m}* monedas en propinas.',
  'Pintaste la fachada de una tienda de ropa por *{m}* monedas.',
  'Atendiste una cafetería durante el almuerzo y el cliente dejó *{m}* monedas.',
  'Reparaste el wifi de la abuela del barrio: *{m}* monedas.',
  'Hiciste de guía turístico por el centro histórico: *{m}* monedas.',
  'Ayudaste en una mudanza de tres pisos y cobraste *{m}* monedas.',
  'Cortaste el pasto de medio vecindario: *{m}* monedas.',
  'Montaste muebles sin instrucciones y te pagaron *{m}* monedas.',
  'Limpiaste una piscina entera: *{m}* monedas.',
  'Diseñaste el logo de una cafetería: *{m}* monedas.',
  'Repartiste paquetes en bicicleta toda la tarde: *{m}* monedas.',
  'Llevaste las cuentas de una tiendita de barrio: *{m}* monedas.',
];

module.exports = {
  name: 'work',
  public: true,
  aliases: ['trabajar'],
  run: async ({ groupJid, senderJid, senderPn, msg, args, reply }) => {
    if (await F.gestionar(ALMACEN, args, senderJid, senderPn, reply)) return;
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoTrabajo, E.TRABAJO_MS);
    if (espera > 0) return reply({ text: `😴 Estás cansado. Puedes volver a trabajar en ${E.formatoTiempo(espera)}.` });
    const ganancia = E.aleatorio(E.TRABAJO_MIN, E.TRABAJO_MAX);
    const texto = ALMACEN.elegir('trabajo', TRABAJOS);
    E.guardarPerfil(groupJid, senderJid, { wallet: p.wallet + ganancia, ultimoTrabajo: Date.now() });
    return reply({ text: `💼 ${F.conMonedas(texto, ganancia)}` });
  },
};
