// Videojuegos aleatorios desde RAWG. Requiere la variable de entorno RAWG_API_KEY (plan gratuito, uso no comercial).
// Al mostrar los datos hay que enlazar a rawg.io (se hace en la ficha con el campo enlace).
const RAWG_BASE = 'https://api.rawg.io/api';
const PAGINAS_MAX = 500;
const TAMANO_PAGINA = 20;
const INTENTOS = 3;

async function pedir(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`RAWG respondió ${res.status}`);
  return res.json();
}

// Devuelve { datos, imagen } con un juego aleatorio que tenga imagen de fondo.
async function aleatorioJuego() {
  const key = process.env.RAWG_API_KEY;
  if (!key) throw new Error('Falta la variable de entorno RAWG_API_KEY.');

  for (let intento = 1; intento <= INTENTOS; intento++) {
    const pagina = 1 + Math.floor(Math.random() * PAGINAS_MAX);
    const { results = [] } = await pedir(`${RAWG_BASE}/games?key=${key}&page=${pagina}&page_size=${TAMANO_PAGINA}`);
    const candidatos = results.filter(g => g.name && g.background_image);
    if (!candidatos.length) continue;

    const juego = candidatos[Math.floor(Math.random() * candidatos.length)];
    const res = await fetch(juego.background_image, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) continue;
    return {
      datos: {
        id: `rawg-${juego.id}`,
        nombre: juego.name,
        fuente: 'RAWG',
        genero: juego.genres?.[0]?.name || 'Videojuego',
        enlace: juego.slug ? `https://rawg.io/games/${juego.slug}` : 'https://rawg.io',
        origen: 'rawg',
        valor: Math.round((juego.rating || 0) * 20),
      },
      imagen: Buffer.from(await res.arrayBuffer()),
    };
  }
  throw new Error('RAWG no devolvió un juego con imagen válida.');
}

module.exports = { aleatorioJuego };
