const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { crearSitio, json, leerJson } = require('./sitio');
const Datos = require('./panel-datos');
const Analiticas = require('./panel-analiticas');
const Editor = require('./scustom-editor');
const PClub = require('./pclub');

// Panel web del bot, solo para la dueña principal. El acceso y las sesiones están en lib/sitio.js.
const PROCESO_PM2 = 'ashp-bot';
const TIPOS = { s: 'image/webp', a: 'audio/ogg', i: 'image/jpeg' };

let plugins = new Map();
let obtenerSock = () => null;

function preparar(losPlugins, getSock) {
  plugins = losPlugins;
  obtenerSock = getSock;
  Editor.preparar(losPlugins);
}

async function reiniciar() {
  await require('./lienzo').avisarReinicio();
  spawn('pm2', ['restart', PROCESO_PM2, '--update-env'], { detached: true, stdio: 'ignore' })
    .on('error', e => console.error('[PANEL] reinicio', e.message)).unref();
}

async function accion(sock, { a, grupo }) {
  if (a === 'olvidar') {
    if (!(await Datos.gruposDelBot(sock)).some(g => g.id === grupo)) throw new Datos.ErrorPanel('Ese grupo ya no está en el bot.');
    return PClub.olvidar(grupo);
  }
  if (a === 'reiniciar') return void setTimeout(module.exports.reiniciar, 500);
  throw new Datos.ErrorPanel('Esa acción no existe.');
}

async function atender(ctx) {
  const { req, res, pathname, searchParams } = ctx;
  const media = req.method === 'GET' && /^\/media\/([sai])\/([0-9a-f]{64})$/.exec(pathname);
  if (media) {
    const ruta = Datos.mediaBaneada(media[1], media[2]);
    if (!ruta) return json(res, 404, { error: 'No existe.' });
    const datos = fs.readFileSync(ruta);
    res.setHeader('Cache-Control', 'private, max-age=1800');
    res.writeHead(200, { 'Content-Type': TIPOS[media[1]], 'Content-Length': datos.length });
    return res.end(datos);
  }

  await Editor.atender(ctx, { admin: true });
  if (res.headersSent) return;

  const sock = obtenerSock();
  if (req.method === 'GET' && pathname === '/api/estado') return json(res, 200, Analiticas.estado(sock));
  if (!sock?.user) throw new Datos.ErrorPanel('El bot se está conectando a WhatsApp. Prueba en unos segundos.');
  if (req.method === 'GET' && pathname === '/api/datos') {
    return json(res, 200, { S: await Datos.leer(sock, plugins), cmds: Datos.comandos(plugins), perms: Datos.permisos(plugins) });
  }
  if (req.method === 'GET' && pathname === '/api/analiticas') {
    const nombres = Object.fromEntries((await Datos.gruposDelBot(sock)).map(g => [g.id, g.subject || 'Grupo sin nombre']));
    return json(res, 200, Analiticas.actividad(plugins, nombres, searchParams.get('dias') === '30' ? 30 : 7));
  }
  if (req.method === 'POST' && pathname === '/api/guardar') {
    await Datos.guardar(sock, plugins, await leerJson(req));
    return json(res, 200, { S: await Datos.leer(sock, plugins) });
  }
  if (req.method === 'POST' && pathname === '/api/accion') {
    await accion(sock, await leerJson(req));
    return json(res, 200, { ok: true });
  }
}

const sitio = crearSitio({ etiqueta: 'PANEL', subdominio: 'panel', cookie: '__Host-panel', pagina: 'index.html', fuentesGoogle: true, atender, alCerrar: () => Editor.olvidar(true) });

module.exports = { preparar, enlace: () => sitio.enlace(), cerrar: sitio.cerrar, abierto: sitio.abierto, rapido: sitio.rapido, reiniciar };
