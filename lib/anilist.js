// Personajes de anime/manga desde AniList (GraphQL, sin API key). Límite: 90 req/min.
// Valor: favoritos del personaje + popularidad de su obra principal, ponderado por rol. Rareza según el valor.
const U = require('./utils');
const ANILIST_URL = 'https://graphql.anilist.co';
const ID_MAX = 300000;
const IDS_POR_CONSULTA = 50;
const RESULTADOS_BUSQUEDA = 10;
const INTENTOS = 3;
const VALOR_MIN = 50;
const GENEROS = { Male: 'Hombre', Female: 'Mujer' };
const MULTIPLICADOR_ROL = { MAIN: 1.5, SUPPORTING: 1.0, BACKGROUND: 0.5 };
const RAREZAS = [
  { min: 1500, nombre: 'Mítico' },
  { min: 800, nombre: 'Legendario' },
  { min: 400, nombre: 'Épico' },
  { min: 200, nombre: 'Raro' },
  { min: 0, nombre: 'Común' },
];

const CAMPOS = `
      id
      name { full }
      image { large }
      favourites
      gender
      media(sort: POPULARITY_DESC, perPage: 1) {
        edges {
          characterRole
          node { title { romaji } popularity averageScore status }
        }
      }
`;

const QUERY = `query ($ids: [Int]) {
  Page(page: 1, perPage: ${IDS_POR_CONSULTA}) {
    characters(id_in: $ids) {${CAMPOS}    }
  }
}`;

const QUERY_BUSQUEDA = `query ($search: String) {
  Page(page: 1, perPage: ${RESULTADOS_BUSQUEDA}) {
    characters(search: $search) {${CAMPOS}    }
  }
}`;

async function consultar(query, variables) {
  const res = await fetch(ANILIST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const cuerpo = await res.json().catch(() => null);
    throw new Error(`AniList respondió ${res.status}: ${cuerpo?.errors?.[0]?.message ?? 'sin detalle'}`);
  }
  const json = await res.json();
  if (json.errors?.length) throw new Error(`AniList: ${json.errors[0].message}`);
  return json.data.Page.characters;
}

function calcularValor(personaje) {
  const edge = personaje.media?.edges?.[0];
  const obra = edge?.node;
  const rol = edge?.characterRole || 'BACKGROUND';
  const popularidad = obra?.popularity || 0;

  let puntaje = (personaje.favourites || 0) * 1.5 + (popularidad / 500) * (MULTIPLICADOR_ROL[rol] ?? 0.5);
  if (obra?.status === 'RELEASING') puntaje *= 1.15;

  const valor = Math.max(VALOR_MIN, Math.round(Math.sqrt(puntaje) * 10));
  const rareza = RAREZAS.find(r => valor >= r.min).nombre;
  return { valor, rareza, obra: obra?.title?.romaji || null, rol };
}

// Devuelve { datos, imagen } con un personaje aleatorio que tenga imagen.
async function aleatorioPersonaje() {
  for (let intento = 1; intento <= INTENTOS; intento++) {
    const ids = Array.from({ length: IDS_POR_CONSULTA }, () => 1 + Math.floor(Math.random() * ID_MAX));
    const candidatos = (await consultar(QUERY, { ids })).filter(c => c.name?.full && c.image?.large);
    if (!candidatos.length) continue;

    const personaje = candidatos[Math.floor(Math.random() * candidatos.length)];
    const imagen = await descargarImagen(personaje);
    if (imagen) return { datos: aDatos(personaje), imagen };
  }
  throw new Error('AniList no devolvió un personaje con imagen válida.');
}

// Busca por nombre y devuelve el personaje cuyo nombre se parece más a lo escrito, o null si no hay resultados.
async function buscarPersonaje(nombre) {
  const candidatos = (await consultar(QUERY_BUSQUEDA, { search: nombre })).filter(c => c.name?.full && c.image?.large);
  if (!candidatos.length) return null;
  const buscado = U.normalizeText(nombre).trim();
  const distancia = c => U.levenshtein(U.normalizeText(c.name.full), buscado);
  const mejor = candidatos.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
  if (distancia(mejor) > Math.max(2, Math.floor(buscado.length / 3))) return null;
  const imagen = await descargarImagen(mejor);
  return imagen ? { datos: aDatos(mejor), imagen } : null;
}

async function descargarImagen(personaje) {
  const res = await fetch(personaje.image.large, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

function aDatos(personaje) {
  const { valor, rareza, obra, rol } = calcularValor(personaje);
  return {
    id: `anilist-${personaje.id}`,
    nombre: personaje.name.full,
    fuente: obra || 'AniList',
    genero: GENEROS[personaje.gender] || 'Desconocido',
    enlace: `https://anilist.co/character/${personaje.id}`,
    origen: 'anilist',
    valor,
    rareza,
    obra,
    rol,
  };
}

module.exports = { aleatorioPersonaje, buscarPersonaje, calcularValor };
