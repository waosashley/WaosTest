const U = require('./utils');

// Frases personalizadas por comando: { siguiente, frases: [{ id, tipo, texto }] } en data/<comando>_frases.json
// {m} = cantidad de monedas. Si el texto no lo incluye, se añade al final.
const PROB_PERSONALIZADAS = 0.7;
const MAX_TEXTO = 300;

const aleatorio = (n) => Math.floor(Math.random() * n);

// tipos: valores válidos (ej. ['exito', 'fallo']). Con un solo tipo, el comando no pide tipo al añadir.
function crearAlmacen(comando, tipos) {
  const archivo = `${comando}_frases.json`;
  const datos = U.loadJSON(archivo, { siguiente: 1, frases: [] });
  const guardar = () => U.saveJSON(archivo, datos);
  const unico = tipos.length === 1;

  const listar = (tipo = null) => datos.frases.filter(f => !tipo || f.tipo === tipo);

  // Devuelve una frase personalizada (con PROB_PERSONALIZADAS) o una de las incorporadas
  function elegir(tipo, incorporadas) {
    const propias = listar(tipo);
    if (propias.length && Math.random() < PROB_PERSONALIZADAS) return propias[aleatorio(propias.length)].texto;
    return incorporadas[aleatorio(incorporadas.length)];
  }

  function agregar(tipo, texto) {
    if (!tipos.includes(tipo)) return { error: `El tipo debe ser ${tipos.map(t => `*${t}*`).join(' o ')}.` };
    const limpio = String(texto || '').trim();
    if (!limpio) return { error: 'Escribe el texto de la frase.' };
    if (limpio.length > MAX_TEXTO) return { error: `La frase no puede tener más de ${MAX_TEXTO} caracteres.` };
    const id = datos.siguiente;
    datos.siguiente += 1;
    datos.frases.push({ id, tipo, texto: limpio });
    guardar();
    return { id };
  }

  function quitar(id) {
    if (!datos.frases.some(f => f.id === id)) return false;
    datos.frases = datos.frases.filter(f => f.id !== id);
    guardar();
    return true;
  }

  return { comando, tipos, unico, listar, elegir, agregar, quitar };
}

const conMonedas = (texto, n) => (texto.includes('{m}') ? texto.replace('{m}', n) : `${texto} *${n}* monedas.`);

// Subcomandos add / list / del (list es público; add y del solo owners). Devuelve true si el subcomando era de gestión.
async function gestionar(almacen, args, senderJid, senderPn, reply) {
  const sub = (args[0] || '').toLowerCase();
  if (!['add', 'list', 'del'].includes(sub)) return false;
  const c = almacen.comando;
  const uso = almacen.unico
    ? `Uso (owners):\n*!${c} add <texto>* (usa {m} para la cantidad)\n*!${c} list*\n*!${c} del <número>*`
    : `Uso (owners):\n*!${c} add ${almacen.tipos.join('|')} <texto>* (usa {m} para la cantidad)\n*!${c} list [${almacen.tipos.join('|')}]*\n*!${c} del <número>*`;

  if (sub === 'list') {
    const filtro = almacen.unico ? null : (args[1] || '').toLowerCase() || null;
    if (filtro && !almacen.tipos.includes(filtro)) {
      reply({ text: uso });
      return true;
    }
    const lista = almacen.listar(filtro);
    if (!lista.length) reply({ text: 'ℹ️ No hay frases personalizadas guardadas.' });
    else reply({ text: lista.map(f => `*#${f.id}* [${f.tipo}] ${f.texto}`).join('\n') });
    return true;
  }
  if (!U.isBotOwner(senderJid, senderPn)) {
    reply({ text: '🔒 Solo owners y VIP pueden usar este subcomando.' });
    return true;
  }
  if (sub === 'add') {
    const tipo = almacen.unico ? almacen.tipos[0] : (args[1] || '').toLowerCase();
    const texto = args.slice(almacen.unico ? 1 : 2).join(' ');
    const r = almacen.agregar(tipo, texto);
    if (r.error) reply({ text: `❌ ${r.error}\n\n${uso}` });
    else reply({ text: `✅ Frase #${r.id} (${tipo}) guardada.` });
    return true;
  }
  const id = Number(args[1]);
  if (!Number.isInteger(id) || !almacen.quitar(id)) reply({ text: uso });
  else reply({ text: `🗑️ Frase #${id} eliminada.` });
  return true;
}

module.exports = { crearAlmacen, conMonedas, gestionar, MAX_TEXTO };
