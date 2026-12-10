// Cliente de Wikidata para personajes ficticios de videojuegos (juego) o películas animadas (pelicula). Sin clave.
const ENDPOINT = 'https://query.wikidata.org/sparql';
const CABECERAS = { 'User-Agent': 'WaosBot-Gacha/1.0 (bot privado de WhatsApp)' };
const CADUCIDAD_MS = 7 * 24 * 60 * 60 * 1000;
const TAMANO_PAGINA = 200;
const PAGINAS = 10;
const GENEROS = { Q6581097: 'Hombre', Q6581072: 'Mujer', Q48270: 'No binario' };
const TIPOS = { juego: 'Q7889', pelicula: 'Q202866' };

// Personaje ficticio (Q95074) con imagen y género, presente en una obra del tipo indicado
function consulta(tipoQ, offset) {
  return `
SELECT ?item ?itemLabel ?gender ?image ?obraLabel WHERE {
  ?item wdt:P31 wd:Q95074; wdt:P21 ?gender; wdt:P18 ?image; wdt:P1441 ?obra.
  ?obra wdt:P31/wdt:P279* wd:${tipoQ}.
  FILTER(?gender IN (wd:Q6581097, wd:Q6581072, wd:Q48270))
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
}
LIMIT ${TAMANO_PAGINA} OFFSET ${offset}`;
}

const pools = {};
const fechas = {};

function esEtiquetaQ(texto) {
  return !texto || /^Q\d+$/.test(texto);
}

async function cargarPool(tipoQ) {
  const offset = Math.floor(Math.random() * PAGINAS) * TAMANO_PAGINA;
  const url = `${ENDPOINT}?format=json&query=${encodeURIComponent(consulta(tipoQ, offset))}`;
  const res = await fetch(url, { headers: { ...CABECERAS, Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Wikidata respondió ${res.status}`);
  const json = await res.json();
  const vistos = new Set();
  const lista = [];
  for (const b of json.results.bindings) {
    const wikidataId = b.item.value.split('/').pop();
    const nombre = b.itemLabel?.value;
    const genero = GENEROS[b.gender.value.split('/').pop()];
    if (esEtiquetaQ(nombre) || !genero || vistos.has(wikidataId)) continue;
    vistos.add(wikidataId);
    const obra = b.obraLabel?.value;
    lista.push({
      wikidataId,
      nombre,
      fuente: esEtiquetaQ(obra) ? 'Desconocida' : obra,
      genero,
      imagenUrl: b.image.value,
    });
  }
  return lista;
}

// tipo: 'juego' o 'pelicula'. Devuelve un personaje aleatorio o null si no hay pool.
async function personajeAleatorio(tipo) {
  const tipoQ = TIPOS[tipo];
  if (!tipoQ) throw new Error(`tipo de Wikidata desconocido: ${tipo}`);
  if (!pools[tipo]?.length || Date.now() - fechas[tipo] > CADUCIDAD_MS) {
    const nueva = await cargarPool(tipoQ);
    if (nueva.length) {
      pools[tipo] = nueva;
      fechas[tipo] = Date.now();
    }
  }
  const lista = pools[tipo] || [];
  return lista.length ? lista[Math.floor(Math.random() * lista.length)] : null;
}

// Wikimedia Commons pide User-Agent y sirve imágenes completas: se pide una versión de 512 px.
async function descargarImagen(url) {
  const u = new URL(url);
  u.searchParams.set('width', '512');
  const res = await fetch(u, { headers: CABECERAS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`imagen ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = { personajeAleatorio, descargarImagen };
