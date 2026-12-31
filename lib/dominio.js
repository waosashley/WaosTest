const https = require('node:https');
const os = require('node:os');
const { Resolver } = require('node:dns/promises');
const { X509Certificate } = require('node:crypto');
const U = require('./utils');
const reenviarGd = require('./gd-reenvio');

// Dirección fija y gratis para las páginas del bot (DuckDNS), servidas por la propia VPS con su certificado HTTPS.
// Cada página tiene su subdominio (panel.x, admin.x, stickers.x, encuestas.x, video.x, lienzo.x, llamadas.x, pclub.x, glm.x), así que ninguna ve las cookies de otra.
// Si no está configurado o algo falla, lib/sitio.js usa el túnel de siempre.
const ARCHIVO = 'dominio.json'; // { nombre, token, probado, cuenta, llave, certificado }
const RENOVAR_MS = 30 * 24 * 60 * 60 * 1000;
const REVISAR_MS = 12 * 60 * 60 * 1000;
const PUERTO = 443;

let datos = U.loadJSON(ARCHIVO, {});
const guardar = () => U.saveJSON(ARCHIVO, datos);
let servidor = null, reloj = null, ocupado = false;
const sitios = new Map(); // subdominio -> función que atiende
let alProbar = () => {};

const base = () => `${datos.nombre}.duckdns.org`;
const vence = () => { try { return Date.parse(new X509Certificate(datos.certificado).validTo); } catch { return 0; } };
const activo = () => !!(servidor?.listening && datos.probado && vence() > Date.now());

// Lo que habla con el exterior, separado para poder probarlo
const red = {
  puerto: PUERTO,
  async duck(parametros) {
    const r = await fetch(`https://www.duckdns.org/update?${new URLSearchParams({ domains: datos.nombre, token: datos.token, ...parametros })}`, { signal: AbortSignal.timeout(20000) })
      .catch(() => { throw new Error('DuckDNS no contestó'); }); // sin el error original: lleva el token en la dirección
    if (!(await r.text()).startsWith('OK')) throw new Error('DuckDNS no aceptó el subdominio o el token');
  },
  async esperarTxt(valor) {
    const dns = new Resolver({ timeout: 4000, tries: 1 });
    dns.setServers(['1.1.1.1', '8.8.8.8']);
    for (let i = 0; i < 24; i++) {
      await U.sleep(5000);
      const hay = await dns.resolveTxt(`_acme-challenge.${base()}`).catch(() => []);
      if (hay.some(x => x.join('') === valor)) return U.sleep(5000);
    }
    throw new Error('DuckDNS tardó demasiado en publicar la comprobación');
  },
  async certificado() {
    const acme = require('acme-client');
    datos.cuenta ||= (await acme.crypto.createPrivateEcdsaKey()).toString();
    const cliente = new acme.Client({ directoryUrl: acme.directory.letsencrypt.production, accountKey: datos.cuenta });
    const [llave, csr] = await acme.crypto.createCsr({ commonName: `*.${base()}`, altNames: [`*.${base()}`] });
    const certificado = await cliente.auto({
      csr, termsOfServiceAgreed: true, challengePriority: ['dns-01'], skipChallengeVerification: true,
      challengeCreateFn: async (_a, _r, valor) => { await red.duck({ txt: valor }); await red.esperarTxt(valor); },
      challengeRemoveFn: async () => { await red.duck({ txt: '', clear: 'true' }).catch(() => {}); },
    });
    return { llave: llave.toString(), certificado: String(certificado) };
  },
};

async function certificar() {
  if (vence() - Date.now() > RENOVAR_MS) return;
  Object.assign(datos, await red.certificado());
  guardar();
  servidor?.setSecureContext({ key: datos.llave, cert: datos.certificado, minVersion: 'TLSv1.2' });
}

const propias = () => new Set(Object.values(os.networkInterfaces()).flat().map(i => i.address));
const pagina = (res, codigo, titulo, texto) => {
  res.writeHead(codigo, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
  res.end(`<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${titulo}</title><body style="font:18px system-ui;background:#ffe9ea;color:#43101f;display:grid;place-items:center;min-height:90vh;text-align:center;padding:20px"><div><h1>${titulo}</h1><p>${texto}</p></div></body></html>`);
};

function atender(req, res) {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  if (!host.endsWith(`.${base()}`)) return req.socket.destroy(); // buscadores de servidores que entran por la IP
  res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  const sub = host.slice(0, -base().length - 1);
  if (sub === 'prueba') {
    const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    // Solo cuenta una visita de fuera: es la que demuestra que el proveedor deja pasar el puerto
    if (!datos.probado && (red.cualquierIp || !propias().has(ip))) {
      datos.probado = true;
      guardar();
      alProbar();
    }
    return pagina(res, 200, '¡Funciona! 🎀', 'Tu dirección ya está lista. Vuelve a WhatsApp.');
  }
  if (sub === 'gd') return reenviarGd(req, res, host);
  const sitio = sitios.get(sub);
  if (!sitio) return pagina(res, 404, 'No hay ninguna página abierta', 'Pide tu enlace en WhatsApp.');
  sitio(req, res);
}

// Conexiones en vivo (WebSocket): solo las aceptan los sitios que las piden
function alSubir(req, conexion, cabeza) {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, ''), sub = host.endsWith(`.${base()}`) ? host.slice(0, -base().length - 1) : '';
  const fn = sitios.get(sub)?.alSubir;
  conexion.on('error', () => conexion.destroy());
  if (fn) fn(req, conexion, cabeza); else conexion.destroy();
}

async function escuchar() {
  if (servidor?.listening) return;
  const s = https.createServer({ key: datos.llave, cert: datos.certificado, minVersion: 'TLSv1.2', headersTimeout: 15000, requestTimeout: 120000 }, atender);
  s.maxConnections = 500;
  s.on('upgrade', alSubir);
  s.on('tlsClientError', (_e, conexion) => conexion.destroy());
  await new Promise((resolver, rechazar) => s.once('error', rechazar).listen(red.puerto, resolver));
  s.on('error', e => console.error('[DOMINIO]', e.message));
  servidor = s;
}

function detener() {
  clearInterval(reloj);
  servidor?.close();
  servidor?.closeAllConnections();
  servidor = null;
}

const revisar = async () => {
  await red.duck({ ip: '' }).catch(e => console.error('[DOMINIO]', e.message)); // vacía: DuckDNS usa la IP desde la que se le llama
  await certificar();
  await escuchar();
};

function vigilar() {
  clearInterval(reloj);
  reloj = setInterval(() => revisar().catch(e => console.error('[DOMINIO]', e.message)), REVISAR_MS);
  reloj.unref();
}

// Al encender el bot. Con el certificado guardado empieza a servir ya, aunque DuckDNS no conteste.
async function iniciar() {
  if (!datos.nombre) return;
  vigilar();
  if (vence() > Date.now()) await escuchar();
  await revisar();
}

// `listo` se llama cuando alguien de fuera abre la dirección de prueba
async function configurar(nombre, token, listo) {
  if (ocupado) throw new Error('ya hay una configuración en marcha');
  ocupado = true;
  const antes = datos;
  detener();
  datos = { ...(antes.nombre === nombre ? antes : { cuenta: antes.cuenta }), nombre, token, probado: false };
  try {
    alProbar = listo;
    await red.duck({ ip: '' });
    await certificar();
    await escuchar();
    vigilar();
    guardar();
    return `https://prueba.${base()}`;
  } catch (e) {
    detener();
    datos = antes;
    if (datos.nombre) { await escuchar().catch(() => {}); vigilar(); }
    guardar();
    throw e;
  } finally { ocupado = false; }
}

function quitar() {
  if (!datos.nombre) return false;
  detener();
  datos = { cuenta: datos.cuenta };
  guardar();
  return true;
}

const direccion = sub => `https://${sub}.${base()}/`;

// Publica un sitio en su subdominio. Devuelve { url, cerrar }.
function servir(sub, fn, enVivo = null) {
  fn.alSubir = enVivo;
  sitios.set(sub, fn);
  return { url: direccion(sub), cerrar: () => { if (sitios.get(sub) === fn) sitios.delete(sub); } };
}

const estado = () => ({ nombre: datos.nombre && base(), probado: !!datos.probado, activo: activo(), vence: vence() });

module.exports = { activo, direccion, iniciar, configurar, quitar, servir, estado, detener, red };
