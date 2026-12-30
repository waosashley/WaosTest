// Resolvedor del desafío anti-bot de YupManga con Playwright (chrome headless).
//
// El challenge_js del sitio lee el DOM de la página de la serie: necesita los
// estilos inline de un contenedor oculto (#ntznhk) para calcular la respuesta.
// La extensión oficial de Mihon/Tachiyomi lo hace con un WebView donde inhibe
// todos los recursos salvo el HTML principal (los estilos que importan están
// inline). Aquí replicamos exactamente eso con playwright-core, que ya viene
// con el bot: navegamos a la URL de la serie sirviendo el snapshot del HTML y
// respondiendo vacío todo lo demás, evaluamos el challenge y devolvemos la
// respuesta. Un sólo navegador persistente para no pagar el arranque, y una
// resolución a la vez.
const path = require('path');
const fs = require('fs');

let navegadorPromesa = null;   // lanzamiento diferido
let ocupado = null;            // cola de resoluciones (mutex)

const jugadorChrome = () => {
  if (process.env.YUP_CHROME_PATH) return process.env.YUP_CHROME_PATH;
  try {
    const raiz = '/root/.cache/ms-playwright';
    const dirs = fs.readdirSync(raiz)
      .filter(d => d.startsWith('chromium-') && !d.includes('headless'))
      .sort()
      .reverse();  // el más nuevo
    for (const d of dirs) {
      for (const sub of ['chrome-linux64', 'chrome-linux']) {
        const p = path.join(raiz, d, sub, 'chrome');
        if (fs.existsSync(p)) return p;
      }
    }
  } catch (_) { /* sin caché de playwright */ }
  return null;
};

async function navegador() {
  if (navegadorPromesa) return navegadorPromesa;
  navegadorPromesa = (async () => {
    const { chromium } = require('playwright-core');
    const ejecutable = jugadorChrome();
    if (!ejecutable) throw new Error('sin chrome disponible para resolver el desafío');
    return chromium.launch({ executablePath: ejecutable, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  })();
  try {
    return await navegadorPromesa;
  } catch (e) {
    navegadorPromesa = null;   // reintenta en la próxima llamada
    throw e;
  }
}

/**
 * Resuelve el challenge. Recibe el challenge_js tal como lo entrega
 * /ajax/get_challenge.php, la URL pública de la página de la serie y su HTML
 * (snapshot bajado antes por HTTP, con nuestras cookies). Devuelve la respuesta
 * en forma de cadena.
 */
async function resolverInterno(challengeJs, urlSerie, htmlSerie) {
  const browser = await navegador();
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    // Todo recurso que no sea el documento principal recibe respuesta vacía
    await page.route('**/*', route => {
      const req = route.request();
      if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
        return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: htmlSerie });
      }
      return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
    });
    await page.goto(urlSerie, { waitUntil: 'domcontentloaded', timeout: 30000 });
    return await page.evaluate(async codigo => {
      try { return await (new Function(codigo))(); } catch (_) { return ''; }
    }, challengeJs);
  } finally {
    await context.close().catch(() => {});
  }
}

/** Igual que resolverInterno pero en serie (el sitio detecta ráfagas). */
function resolver(challengeJs, urlSerie, htmlSerie) {
  const tarea = (ocupado || Promise.resolve()).then(
    () => resolverInterno(challengeJs, urlSerie, htmlSerie),
    () => resolverInterno(challengeJs, urlSerie, htmlSerie),
  );
  ocupado = tarea.catch(() => {});
  return tarea;
}

async function cerrar() {
  if (navegadorPromesa) {
    const b = await navegadorPromesa.catch(() => null);
    if (b) await b.close().catch(() => {});
    navegadorPromesa = null;
  }
}

module.exports = { resolver, cerrar };
