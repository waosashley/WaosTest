const U = require('./utils');

// Frases personalizadas de !slut: { siguiente, frases: [{ id, tipo: 'exito'|'fallo', texto }] }
// {m} = monedas. Si el texto no lo incluye, se añade la cantidad al final.
const ARCHIVO = 'slut_frases.json';
const datos = U.loadJSON(ARCHIVO, { siguiente: 1, frases: [] });
const guardar = () => U.saveJSON(ARCHIVO, datos);

const TIPOS = { exito: 'exito', éxito: 'exito', fallo: 'fallo', fallido: 'fallo' };
const MAX_TEXTO = 300;

function tipo(texto) {
  return TIPOS[String(texto || '').toLowerCase()] || null;
}

function listar(tipoFiltro = null) {
  return datos.frases.filter(f => !tipoFiltro || f.tipo === tipoFiltro);
}

// Añade una frase. Devuelve { id } o { error }.
function agregar(tipoTexto, texto) {
  const t = tipo(tipoTexto);
  if (!t) return { error: 'El tipo debe ser *exito* o *fallo*.' };
  const limpio = String(texto || '').trim();
  if (!limpio) return { error: 'Escribe el texto de la frase.' };
  if (limpio.length > MAX_TEXTO) return { error: `La frase no puede tener más de ${MAX_TEXTO} caracteres.` };
  const id = datos.siguiente;
  datos.siguiente += 1;
  datos.frases.push({ id, tipo: t, texto: limpio });
  guardar();
  return { id };
}

function quitar(id) {
  if (!datos.frases.some(f => f.id === id)) return false;
  datos.frases = datos.frases.filter(f => f.id !== id);
  guardar();
  return true;
}

module.exports = { tipo, listar, agregar, quitar, MAX_TEXTO };
