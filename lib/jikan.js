// Personajes de anime desde Jikan (API no oficial de MyAnimeList). Sin API key.
// Límites: 3 req/s y 60 req/min. Se serializan las peticiones con un hueco mínimo entre ellas.
const JIKAN_BASE = 'https://api.jikan.moe/v4';
const GAP_MS = 400;
const INTENTOS = 4;
const PLACEHOLDER = 'questionmark';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let cola = Promise.resolve();
function esperarTurno() {
  const turno = cola.then(() => sleep(GAP_MS));
  cola = turno;
  return turno;
}

async function pedir(url) {
  for (let intento = 1; ; intento++) {
    await esperarTurno();
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (res.ok) return res.json();
    const reintentable = res.status === 429 || res.status >= 500;
    if (!reintentable || intento >= INTENTOS) throw new Error(`Jikan respondió ${res.status}`);
    await sleep(Math.min(6000, 650 * 2 ** (intento - 1)));
  }
}

// Devuelve { datos, imagen } con un personaje aleatorio que tenga imagen real (no el placeholder de MAL).
async function aleatorioPersonaje() {
  for (let intento = 1; intento <= 3; intento++) {
    const { data } = await pedir(`${JIKAN_BASE}/random/characters`);
    const url = data?.images?.jpg?.image_url;
    if (!data?.mal_id || !data?.name || !url || url.includes(PLACEHOLDER)) continue;

    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) continue;
    return {
      datos: {
        id: `jikan-${data.mal_id}`,
        nombre: data.name,
        fuente: 'MyAnimeList (Jikan)',
        genero: 'Desconocido',
        enlace: data.url || `https://myanimelist.net/character/${data.mal_id}`,
        origen: 'jikan',
        valor: valorDesdeFavoritos(data.favorites),
      },
      imagen: Buffer.from(await res.arrayBuffer()),
    };
  }
  throw new Error('Jikan no devolvió un personaje con imagen válida.');
}

// Escala logarítmica: 0 favoritos → 0, ~10 → 25, ~100 → 50, ~1000 → 75, ~10000 o más → 100.
function valorDesdeFavoritos(favoritos) {
  return Math.min(100, Math.round(Math.log10((favoritos || 0) + 1) * 25));
}

module.exports = { aleatorioPersonaje };
