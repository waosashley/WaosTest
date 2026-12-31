// Escenarios de !pclub web: durante unas horas, en un grupo, unos personajes concretos hacen un papel en una situación
// y se enteran de lo que se habla. Aquí está lo que dura y cuándo les toca; lo que dicen lo hace lib/pclub.js.
// { contexto, papeles: [{ personaje, papel }], personas: [{ nombre, papel, ids }], entran, inicio, hasta }. hasta: 0 si terminó;
// se conserva para volver a usarlo.
const { CARACTER } = require('./pclub-escenario-ia');

const LIMITES = { contexto: 1500, papel: 150, nombre: 40, papeles: 8, personas: 12 };
const ENTRAN = ['llamadas', 'nombre', 'solas']; // solo con !pclub o respondiéndoles; también por su nombre; también sin que nadie les hable
const HORAS = [1, 3, 6, 12, 24];
const MAX_OIDO = 200; // letras de cada mensaje del chat
const MAX_CHAT = 15; // mensajes que se recuerdan entre una respuesta y la siguiente
const CADA = 8; // mensajes hasta que se meten solas
const PAUSA_NOMBRE_MS = 8000;
const PAUSA_SOLAS_MS = 45000;

const limpio = (t, max) => String(t ?? '').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const enLinea = (t, max) => limpio(String(t ?? '').replace(/\s+/g, ' '), max);

module.exports = function crear({ estado, guardar, vaciar, elenco }) {
  const chats = new Map(); // grupo -> { oido: [{ autor, mensaje }], sin: mensajes sin que hablen, ultima, ocupado }. Solo en memoria.
  const chat = grupo => { if (!chats.has(grupo)) chats.set(grupo, { oido: [], sin: 0, ultima: 0, ocupado: false }); return chats.get(grupo); };

  const guardado = grupo => estado.grupos[grupo]?.escenario || null;
  function vivo(grupo, ahora = Date.now()) {
    const e = guardado(grupo);
    if (!e?.hasta) return null;
    if (e.hasta > ahora) return e;
    terminar(grupo); // se le acabó el tiempo
    return null;
  }

  // Datos de la página → escenario, o { error }
  function validar(d) {
    const contexto = limpio(d.contexto, LIMITES.contexto), conocidos = elenco();
    const lista = x => (Array.isArray(x) ? x.filter(p => p && typeof p === 'object') : []);
    const papeles = lista(d.papeles).map(p => ({ personaje: String(p.personaje), papel: enLinea(p.papel, LIMITES.papel) }));
    const personas = lista(d.personas).map(p => ({ nombre: enLinea(p.nombre, LIMITES.nombre), papel: enLinea(p.papel, LIMITES.papel), ...(Array.isArray(p.ids) && p.ids.length && { ids: p.ids }) })).filter(p => p.nombre);
    if (contexto.length < 5) return { error: 'Cuenta qué está pasando en el escenario.' };
    if (!papeles.length) return { error: 'Elige al menos un personaje.' };
    if (papeles.length > LIMITES.papeles) return { error: `Son demasiados personajes: máximo ${LIMITES.papeles}.` };
    if (personas.length > LIMITES.personas) return { error: `Son demasiadas personas: máximo ${LIMITES.personas}.` };
    if (papeles.some(p => !conocidos.includes(p.personaje)) || new Set(papeles.map(p => p.personaje)).size !== papeles.length) return { error: 'Hay un personaje repetido o que no existe.' };
    if (!ENTRAN.includes(d.entran) || !HORAS.includes(d.horas)) return { error: 'Elige cuándo hablan y cuánto dura.' };
    return { contexto, papeles, personas, entran: d.entran, horas: d.horas };
  }

  // Empieza uno nuevo, o cambia el que está en marcha sin que olviden lo ocurrido. La hora de cierre cuenta desde ahora.
  function poner(grupo, e, ahora = Date.now()) {
    const antes = vivo(grupo, ahora);
    estado.grupos[grupo] = { turnos: [], ...estado.grupos[grupo], escenario: { ...e, inicio: antes?.inicio || ahora, hasta: ahora + e.horas * 3600000 } };
    if (!antes) { vaciar(grupo); chats.delete(grupo); }
    guardar();
    return !antes;
  }

  function terminar(grupo) {
    const e = guardado(grupo);
    if (!e?.hasta) return false;
    e.hasta = 0;
    chats.delete(grupo);
    vaciar(grupo); // que la boda no siga en las charlas normales
    guardar();
    return true;
  }

  // Apunta un mensaje del chat. Devuelve true si les toca hablar; entonces hay que llamar a libre() al acabar.
  function oir(grupo, dicho, nombran, ahora = Date.now()) {
    const e = vivo(grupo, ahora), c = chat(grupo);
    if (!e) return false;
    const pausa = ahora - c.ultima;
    c.sin++;
    const toca = !c.ocupado && (nombran ? e.entran !== 'llamadas' && pausa >= PAUSA_NOMBRE_MS : e.entran === 'solas' && c.sin >= CADA && pausa >= PAUSA_SOLAS_MS);
    if (toca) { c.ocupado = true; c.ultima = ahora; c.sin = 0; return true; } // este va como el mensaje al que contestan
    c.oido = [...c.oido, dicho].slice(-MAX_CHAT);
    return false;
  }
  const libre = grupo => { chat(grupo).ocupado = false; };
  const oido = grupo => [...chat(grupo).oido];
  // Lo que ya se le contó a la IA queda en la conversación; lo que llegó mientras pensaba, sigue pendiente
  function contado(grupo, dichos) {
    const c = chat(grupo);
    c.oido = c.oido.filter(x => !dichos.includes(x));
    c.sin = 0;
    c.ultima = Date.now();
  }

  const personaDe = (e, jids) => e.personas.find(p => p.ids?.some(j => jids.includes(j))) || null;
  const paraIA = e => ({ contexto: e.contexto, papeles: e.papeles.map(p => ({ personaje: p.personaje, papel: p.papel || 'el que mejor encaje en la situación', caracter: CARACTER[p.personaje] })), ...(e.personas.length && { personas: e.personas.map(({ nombre, papel }) => ({ nombre, papel: papel || 'participa' })) }) });

  return { LIMITES, ENTRAN, HORAS, MAX_OIDO, CADA, vivo, guardado, validar, poner, terminar, oir, libre, oido, contado, personaDe, paraIA };
};
