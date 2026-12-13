const E = require('../lib/economy');

const APAGADA = '💤 La economía está desactivada en este grupo. Un admin la activa con *!economy on*.';

// {m} = monedas ganadas
const TRABAJOS = [
  'Repartiste pizzas toda la tarde y te dieron propina: *{m}* monedas.',
  'Arreglaste una bicicleta oxidada a un vecino y te pagó *{m}* monedas.',
  'Vendiste limonada en la esquina en pleno calor: *{m}* monedas.',
  'Cuidaste el jardín de una señora que te regaló *{m}* monedas y una galleta.',
  'Diste clases particulares de matemáticas: ganaste *{m}* monedas.',
  'Lavaste coches bajo el sol y reuniste *{m}* monedas.',
  'Animaste una fiesta de cumpleaños como DJ y cobraste *{m}* monedas.',
  'Programaste una página web para una panadería: *{m}* monedas.',
  'Cuadraste la caja de un supermercado sin errores y te dieron *{m}* monedas de premio.',
  'Paseaste a seis perros a la vez en el parque: *{m}* monedas.',
  'Hiciste de mesero en una boda y te dieron *{m}* monedas en propinas.',
  'Vendiste empanadas en el piso 4 de la oficina: *{m}* monedas.',
  'Pintaste la fachada de una tienda de ropa por *{m}* monedas.',
  'Recogiste hojas de un parque entero: *{m}* monedas.',
  'Atendiste una cafetería durante el almuerzo y el cliente dejó *{m}* monedas.',
  'Repartiste volantes toda la mañana: *{m}* monedas.',
  'Reparaste el wifi de la abuela del barrio: *{m}* monedas.',
  'Cocinaste el almuerzo para una obra de construcción: *{m}* monedas.',
  'Hiciste de guía turístico por el centro histórico: *{m}* monedas.',
  'Vendiste dulces a la salida del colegio: *{m}* monedas.',
  'Ayudaste en una mudanza de tres pisos y cobraste *{m}* monedas.',
  'Cortaste el pasto de medio vecindario: *{m}* monedas.',
  'Tocaste la guitarra en el metro y te echaron *{m}* monedas.',
  'Cuidaste niños toda una tarde: *{m}* monedas.',
  'Editaste videos para un youtuber local: *{m}* monedas.',
  'Montaste muebles de IKEA sin instrucciones y te pagaron *{m}* monedas.',
  'Vendiste plantas en el mercado del domingo: *{m}* monedas.',
  'Limpiaste una piscina entera: *{m}* monedas.',
  'Diseñaste el logo de una cafetería: *{m}* monedas.',
  'Fuiste extra en un comercial de televisión: *{m}* monedas.',
  'Organizaste el garaje de un vecino y encontraste *{m}* monedas de regalo.',
  'Repartiste paquetes en bicicleta toda la tarde: *{m}* monedas.',
  'Cantaste en la plaza y el público echó *{m}* monedas en tu sombrero.',
  'Llevaste las cuentas de una tiendita de barrio: *{m}* monedas.',
  'Trabajaste de jardinero en un condominio: *{m}* monedas.',
  'Vendiste café en la estación del bus: *{m}* monedas.',
  'Tradujiste el menú de un restaurante al inglés: *{m}* monedas.',
  'Cuidaste una tienda mientras el dueño descansaba: *{m}* monedas.',
  'Entregaste paquetes en todo el barrio sin perder ninguno: *{m}* monedas.',
  'Tomaste fotos para el catálogo de una zapatería: *{m}* monedas.',
  'Recogiste basura en la playa y te premiaron con *{m}* monedas.',
  'Enseñaste a sentarse a un perro y su dueño te pagó *{m}* monedas.',
  'Vendiste algodón de azúcar en la feria: *{m}* monedas.',
  'Arbitraste un torneo de fútbol infantil: *{m}* monedas.',
  'Diste un taller de origami en la biblioteca: *{m}* monedas.',
  'Lavaste la ropa de un hotel entero: *{m}* monedas.',
  'Vigilaste una fiesta de quince años sin que nadie se colara: *{m}* monedas.',
  'Vendiste aguacates en la carretera: *{m}* monedas.',
  'Fuiste modelo para un catálogo de gafas de sol: *{m}* monedas.',
];

module.exports = {
  name: 'w',
  public: true,
  aliases: ['trabajar', 'work'],
  run: async ({ groupJid, senderJid, msg, reply }) => {
    if (!E.activa(groupJid)) return reply({ text: APAGADA });
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoTrabajo, E.TRABAJO_MS);
    if (espera > 0) return reply({ text: `😴 Estás cansado. Puedes volver a trabajar en ${E.formatoTiempo(espera)}.` });
    const ganancia = E.aleatorio(E.TRABAJO_MIN, E.TRABAJO_MAX);
    const plantilla = TRABAJOS[E.aleatorio(0, TRABAJOS.length - 1)];
    E.guardarPerfil(groupJid, senderJid, { saldo: p.saldo + ganancia, ultimoTrabajo: Date.now() });
    return reply({ text: `💼 ${plantilla.replace('{m}', ganancia)}` });
  },
};
