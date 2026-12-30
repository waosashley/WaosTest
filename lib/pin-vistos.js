// Lo que !pin y !pinvideo ya enviaron en cada chat, para no repetirlo aunque se busque lo mismo o se reinicie el bot.
const path = require('path');
const { DATA_DIR, leerJSON, guardarJSON } = require('./datos');

const ARCHIVO = path.join(DATA_DIR, 'pinVistos.json');
const MAX_POR_CHAT = 3000; // claves; al pasarse se olvidan las más antiguas
const MAX_EXTRA = 3; // búsquedas parecidas por comando cuando la normal ya no trae bastante nuevo
const PARECIDAS = ['fotos', 'aesthetic', 'imágenes', 'wallpaper', 'icons', 'edit'];

let vistos; // { [chat]: [claves, de la más antigua a la más reciente] }
const lista = chat => ((vistos ??= leerJSON(ARCHIVO, {}))[chat] ||= []);
const guardar = () => { try { guardarJSON(ARCHIVO, vistos); } catch (e) { console.error('[PIN] No pude guardar lo ya enviado:', e.message); } };

const visto = (chat, claves) => { const l = lista(chat); return claves.some(c => l.includes(c)); };

function marcar(chat, claves) {
  const l = lista(chat).filter(c => !claves.includes(c));
  vistos[chat] = [...l, ...claves].slice(-MAX_POR_CHAT);
  guardar();
}

function liberar(chat, claves) {
  vistos[chat] = lista(chat).filter(c => !claves.includes(c));
  guardar();
}

// Busca hasta juntar "cuantos" resultados que no hayan salido en el chat. Si ya salieron todos, devuelve los más antiguos y repetidos: true.
// buscar(texto) → resultados; clavesDe(resultado) → lo que lo identifica
async function elegir({ chat, query, cuantos, buscar, clavesDe }) {
  const todos = [], claves = new Set();
  const sumar = lista => {
    for (const r of lista) {
      const suyas = clavesDe(r);
      if (!suyas.length || suyas.some(c => claves.has(c))) continue;
      suyas.forEach(c => claves.add(c));
      todos.push(r);
    }
  };
  const nuevos = () => todos.filter(r => !visto(chat, clavesDe(r)));
  sumar(await buscar(query));
  if (nuevos().length < todos.length) { // ya se había buscado algo así
    const desde = Math.floor(Math.random() * PARECIDAS.length);
    for (let i = 0; i < MAX_EXTRA && nuevos().length < cuantos; i++) {
      sumar(await buscar(`${query} ${PARECIDAS[(desde + i) % PARECIDAS.length]}`).catch(() => []));
    }
  }
  const sinVer = nuevos();
  if (sinVer.length || !todos.length) return { resultados: sinVer, repetidos: false };
  const l = lista(chat), ultima = r => Math.max(...clavesDe(r).map(c => l.lastIndexOf(c)));
  return { resultados: todos.sort((a, b) => ultima(a) - ultima(b)), repetidos: true };
}

module.exports = { elegir, visto, marcar, liberar };
