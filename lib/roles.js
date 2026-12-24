const U = require('./utils');
const Mutes = require('./mutes');
const Nombres = require('./nombres');

const NOMBRE_ROL = { tester: 'tester', owner: 'owner', vip: 'VIP' };

// Todos los identificadores de una persona (número y LID), para dar o quitar el rol en ambos
async function identificadores(sock, jid) {
  const jids = await U.jidsDeUsuario(sock, jid);
  if (jid.endsWith('@s.whatsapp.net')) {
    const lid = await sock.signalRepository?.lidMapping?.getLIDForPN?.(jid).catch(() => null);
    if (lid) jids.push(lid);
  }
  return jids;
}

// Una fila por persona: se guardan su número y su LID, pero solo se muestra una vez.
// entradas: [{ num, restanteMs }], con restanteMs null si es permanente
async function filas(sock, entradas, conNumero = false) {
  const personas = new Map();
  for (const { num, restanteMs = null } of entradas) {
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(`${num}@lid`).catch(() => null);
    const numero = pn ? U.userNum(pn) : num;
    if (!personas.has(numero)) personas.set(numero, { numero, restanteMs });
  }
  return Promise.all([...personas.values()].map(async ({ numero, restanteMs }) => {
    const nombre = await Nombres.obtener(sock, `${numero}@s.whatsapp.net`);
    const quien = !nombre ? numero : conNumero ? `${nombre} (${numero})` : nombre;
    return restanteMs == null ? quien : `${quien} — temporal, quedan ${Mutes.formatoRestante(restanteMs)}`;
  }));
}

const bloque = (titulo, lista) => `${titulo}\n${lista.length ? lista.map((f, i) => `${i + 1}. ${f}`).join('\n') : '(ninguno)'}`;

module.exports = { NOMBRE_ROL, identificadores, filas, bloque };
