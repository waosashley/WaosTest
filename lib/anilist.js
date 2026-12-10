// Cliente mínimo de AniList para sacar personajes aleatorios (API pública, sin clave).
const ENDPOINT = 'https://graphql.anilist.co';
const REINTENTOS = 8;

const CONSULTA_PERSONAJE = `
query ($id: Int) {
  Character(id: $id) {
    id
    name { full }
    image { large }
    gender
    media(perPage: 5, sort: POPULARITY_DESC) { nodes { title { romaji english } isAdult } }
  }
}`;

const CONSULTA_MAX_ID = `
query {
  Page(page: 1, perPage: 1) { characters(sort: ID_DESC) { id } }
}`;

let maxIdCache = null;

async function consulta(query, variables) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`AniList respondió ${res.status}`);
  const json = await res.json();
  return json.data;
}

async function idMaximo() {
  if (maxIdCache) return maxIdCache;
  const data = await consulta(CONSULTA_MAX_ID);
  maxIdCache = data?.Page?.characters?.[0]?.id || 0;
  return maxIdCache;
}

function traducirGenero(g) {
  if (!g) return 'Desconocido';
  const m = g.toLowerCase();
  if (m === 'female') return 'Mujer';
  if (m === 'male') return 'Hombre';
  return g;
}

// Convierte la respuesta de AniList al formato del gacha. Devuelve null si el personaje no sirve.
// Se descartan los sin género y los de imagen genérica (AniList usa un avatar "default" cuando no tiene arte).
function normalizar(c) {
  if (!c?.name?.full || !c.image?.large) return null;
  if (!c.gender || /default/i.test(c.image.large)) return null;
  const medios = c.media?.nodes || [];
  if (medios.some(m => m.isAdult)) return null;
  const titulo = medios[0]?.title;
  return {
    anilistId: c.id,
    nombre: c.name.full,
    fuente: titulo?.romaji || titulo?.english || 'Desconocida',
    genero: traducirGenero(c.gender),
    imagenUrl: c.image.large,
  };
}

// Devuelve un personaje aleatorio de AniList o null si no encontró uno válido tras varios intentos.
async function personajeAleatorio() {
  const max = await idMaximo();
  if (!max) return null;
  for (let i = 0; i < REINTENTOS; i++) {
    const id = Math.floor(Math.random() * max) + 1;
    try {
      const data = await consulta(CONSULTA_PERSONAJE, { id });
      const personaje = normalizar(data?.Character);
      if (personaje) return personaje;
    } catch (e) {
      console.error('[ANILIST]', e.message);
      if (String(e.message).includes('429')) return null;
    }
  }
  return null;
}

async function descargarImagen(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`imagen ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = { personajeAleatorio, descargarImagen, normalizar };
