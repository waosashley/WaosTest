const U = require('../lib/utils');
const E = require('../lib/economy');
const SF = require('../lib/slutfrases');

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

// Con probabilidad PROB_PROPIAS usa una frase añadida por owners (si hay), si no una de las incorporadas
const PROB_PROPIAS = 0.7;
const frase = (tipo, incorporadas) => {
  const propias = SF.listar(tipo);
  if (propias.length && Math.random() < PROB_PROPIAS) return plantilla(propias).texto;
  return plantilla(incorporadas);
};
const conMonedas = (texto, n) => (texto.includes('{m}') ? texto.replace('{m}', n) : `${texto} *${n}* monedas.`);

const USO_ADMIN = 'Uso (owners):\n*!slut add exito|fallo <texto>* (usa {m} para la cantidad)\n*!slut list [exito|fallo]*\n*!slut del <número>*';

async function gestionarFrases(args, senderJid, senderPn, reply) {
  const esOwner = U.isBotOwner(senderJid, senderPn);
  const sub = (args[0] || '').toLowerCase();
  if (sub === 'list') {
    const filtro = args[1] ? SF.tipo(args[1]) : null;
    if (args[1] && !filtro) return reply({ text: USO_ADMIN });
    const lista = SF.listar(filtro);
    if (!lista.length) return reply({ text: 'ℹ️ No hay frases personalizadas guardadas.' });
    return reply({ text: lista.map(f => `*#${f.id}* [${f.tipo}] ${f.texto}`).join('\n') });
  }
  if (!esOwner) return reply({ text: '🔒 Solo owners y VIP pueden usar este subcomando.' });
  if (sub === 'add') {
    const r = SF.agregar(args[1], args.slice(2).join(' '));
    if (r.error) return reply({ text: `❌ ${r.error}\n\n${USO_ADMIN}` });
    return reply({ text: `✅ Frase #${r.id} (${SF.tipo(args[1])}) guardada.` });
  }
  const id = Number(args[1]);
  if (!Number.isInteger(id) || !SF.quitar(id)) return reply({ text: `Uso: *!slut del <número>*\n${USO_ADMIN}` });
  return reply({ text: `🗑️ Frase #${id} eliminada.` });
}

module.exports = {
  name: 'slut',
  public: true,
  run: async ({ groupJid, senderJid, senderPn, msg, args, reply }) => {
    const sub = (args[0] || '').toLowerCase();
    if (['add', 'list', 'del'].includes(sub)) return gestionarFrases(args, senderJid, senderPn, reply);
    if (!E.activa(groupJid)) return;
    const p = E.perfil(groupJid, senderJid, msg.pushName);
    const espera = E.restante(p.ultimoArriesgado, E.ARRIESGADO_MS);
    if (espera > 0) return reply({ text: `🕒 Aún te recuperas del último encargo. Vuelve en ${E.formatoTiempo(espera)}.` });

    const ahora = { ultimoArriesgado: Date.now() };
    if (Math.random() < 0.5) {
      const ganancia = E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX);
      E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet + ganancia });
      return reply({ text: `⚠️ ${conMonedas(frase('exito', EXITOS), ganancia)}` });
    }
    if (p.wallet <= 0) {
      E.guardarPerfil(groupJid, senderJid, ahora);
      return reply({ text: `⚠️ ${SIN_DINERO}` });
    }
    const perdida = Math.min(p.wallet, E.aleatorio(E.RIESGO_MIN, E.RIESGO_MAX));
    E.guardarPerfil(groupJid, senderJid, { ...ahora, wallet: p.wallet - perdida });
    return reply({ text: `⚠️ ${conMonedas(frase('fallo', FALLOS), perdida)}` });
  },
};
