const E = require('../lib/economy');
const F = require('../lib/frases');

const ALMACEN = F.crearAlmacen('crime', ['exito', 'fallo']);


// {m} = monedas en juego. Ninguno dice si fue bueno o malo: el número y la frase hablan solos.
const EXITOS = [
  'Robaste una tienda de conveniencia mientras el cajero veía el partido: *{m}* monedas.',
  'Hackeaste la cuenta de un influencer y le cobraste un "rescate" de *{m}* monedas.',
  'Vendiste un "reloj de lujo" en la calle que resultó ser auténtico: *{m}* monedas.',
  'Entraste a una fiesta sin invitación y saliste con la cartera de un invitado: *{m}* monedas.',
  'Cambiaste billetes falsos por reales en una casa de cambio distraída: *{m}* monedas.',
  'Robaste una joyería con un plan perfecto y te quedaste con *{m}* monedas.',
  'Le cambiaste el cartel a un camión blindado y recogiste *{m}* monedas.',
  'Te hiciste pasar por técnico del gas y saliste con *{m}* monedas del armario.',
  'Estafaste a un turista con un "tour" de la ciudad: *{m}* monedas.',
  'Robaste un banco de peluche de una feria y lo vendiste por *{m}* monedas.',
  'Abriste una caja fuerte de una oficina vacía con un clip: *{m}* monedas.',
  'Vendiste "entradas VIP" para un concierto que nunca existió: *{m}* monedas.',
  'Te colaste en un casino y te fuiste con *{m}* monedas en el bolsillo.',
  'Hiciste un cambio de identidad en la aduana y te pagaron *{m}* monedas.',
  'Robaste una caja de cervezas de un camión de reparto: *{m}* monedas.',
  'El perro del vecino te trajo *{m}* monedas escondidas en el collar.',
  'Clonaste la tarjeta de un cliente distraído y sacaste *{m}* monedas.',
  'Vaciaste la alcancería de un niño sin que se diera cuenta: *{m}* monedas.',
  'Vendiste un "pasaporte turístico" a un extranjero confiado: *{m}* monedas.',
  'Abriste una cuenta a nombre de tu tía y le sacaste *{m}* monedas sin que se enterara.',
  'Desviaste un pedido de Amazon a tu casa y lo revendiste por *{m}* monedas.',
  'Organizaste una rifa falsa en el grupo y te quedaste con *{m}* monedas.',
  'Cambiaste el premio de una máquina de peluches por dinero: *{m}* monedas.',
  'Robaste una pintura "sin valor" de un museo y resultó valer *{m}* monedas.',
  'Te colaste en el tren sin pagar y el revisor te dio *{m}* monedas por no multarte.',
  'Vendiste el mismo celular a tres personas distintas: *{m}* monedas.',
  'Hiciste una colecta para un perro inexistente y recaudaste *{m}* monedas.',
  'Rompiste una máquina expendedora y te encontraste *{m}* monedas dentro.',
  'Te llevaste el premio de una pelea de gallos con cara de inocente: *{m}* monedas.',
  'Asaltaste una panadería a las 5 de la mañana y saliste con *{m}* monedas y un pan.',
  'Robaste el bolso de un político distraído: *{m}* monedas en efectivo.',
];

const FALLOS = [
  'Intentaste robar una joyería, la policía te atrapó y los sobornaste con *{m}* monedas.',
  'Te pillaron saltando la reja de una mansión. Pagaste *{m}* monedas para que no te denunciaran.',
  'Robaste una tienda, pero la alarma sonó antes de salir. La multa fue de *{m}* monedas.',
  'Cambiaste billetes falsos y el cajero te reconoció. Te costó *{m}* monedas de fianza.',
  'Intentaste estafar a un turista, pero era policía encubierto. Te cobraron *{m}* monedas de multa.',
  'Te cayó un cargo por vender entradas falsas: *{m}* monedas en abogados.',
  'Te atraparon con una cartera que no era tuya. Pagaste *{m}* monedas para salir del problema.',
  'Quisiste abrir una caja fuerte con un clip y se te rompió. Reparación: *{m}* monedas.',
  'La cámara de seguridad te grabó robando. Pagaste *{m}* monedas para que borraran el video.',
  'Te escapaste del policía a pie, tropezaste y tuviste que pagar *{m}* monedas al hospital.',
  'El banco congeló tu cuenta por una transferencia sospechosa: *{m}* monedas de comisión.',
  'Te quedaste dormido durante el robo y el dueño te dio una patada que cuesta *{m}* monedas.',
  'Tu coartada era tu mejor amigo, y te cobró *{m}* monedas por mentir.',
  'Intentaste escalar un muro y te caíste sobre el puesto de frutas: *{m}* monedas de daños.',
  'Te grabaron robando un puesto de tacos. El dueño exigió *{m}* monedas para no hacerte un video viral.',
  'Un taxista te reconoció y se quedó con *{m}* monedas por el silencio.',
  'Olvidaste la máscara en casa y el vecino te identificó. Costó *{m}* monedas arreglarlo.',
  'Entraste a la casa equivocada. Los dueños pidieron *{m}* monedas por no llamar a la policía.',
  'Tu plan era perfecto, pero el GPS del auto te delató: *{m}* monedas de multa.',
  'Robaste una bicicleta que resultó ser de un policía: *{m}* monedas de fianza.',
  'Te escondiste en un contenedor y el camión te llevó al vertedero. Te cobraron *{m}* monedas por rescatarte.',
  'Te atrapó el guardia de seguridad de un centro comercial. Soborno: *{m}* monedas.',
  'Intentaste escapar en un patinete robado. Pagaste *{m}* monedas por el daño al patinete.',
  'La vecina llamó a la policía con el teléfono que intentabas robar. Te costó *{m}* monedas.',
  'Te pillaron vendiendo lotería falsa en el metro: *{m}* monedas de multa.',
  'Subiste una foto del robo a redes sociales y la policía llegó en 10 minutos: *{m}* monedas.',
  'Chocaste el auto de la huida contra un poste. Reparación: *{m}* monedas.',
  'Un loro te delató frente a toda la plaza: *{m}* monedas para callarlo.',
];

const SIN_DINERO = [
  'Intentaste robar una joyería, pero no tenías ni un peso para sobornar al policía. Te libraste de milagro.',
  'Te atraparon robando un banco de peluche. Como no tenías monedas, te dejaron ir con una advertencia.',
  'Quisiste robar un camión, pero se te cayó la cartera antes de subir. Sin monedas, sin castigo.',
];

const plantilla = lista => lista[E.aleatorio(0, lista.length - 1)];

module.exports = {
  name: 'crime',
  public: true,
  aliases: [],
  run: async ({ groupJid, senderJid, senderPn, msg, args, reply }) => {
    if (await F.gestionar(ALMACEN, args, senderJid, senderPn, reply)) return;
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoCrimen, E.CRIMEN_MS);
    if (espera > 0) return reply({ text: `🚓 La policía sigue buscándote. Puedes intentarlo otra vez en ${E.formatoTiempo(espera)}.` });

    const ahora = { ultimoCrimen: Date.now() };
    if (Math.random() < 0.7) {
      const ganancia = E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX);
      E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet + ganancia });
      return reply({ text: `🥷 ${F.conMonedas(ALMACEN.elegir('exito', EXITOS), ganancia)}` });
    }
    if (p.wallet <= 0) {
      E.guardarPerfil(groupJid, senderJid, ahora);
      return reply({ text: `🚨 ${plantilla(SIN_DINERO)}` });
    }
    const perdida = Math.min(p.wallet, E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX));
    E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet - perdida });
    return reply({ text: `🚨 ${F.conMonedas(ALMACEN.elegir('fallo', FALLOS), perdida)}` });
  },
};
