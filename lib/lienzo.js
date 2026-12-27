const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { fork } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const sharp = require('sharp');
const U = require('./utils');
const Dominio = require('./dominio');
const Nombres = require('./nombres');
const Perfiles = require('./scustom-perfiles');
const { nombreLimpio } = require('./lienzo-nombre');

// Lienzo comunitario: abre su proceso (lib/lienzo-servidor.js) y lo publica en su subdominio.
// El bot solo hace de puente y reparte los enlaces: no dibuja nada.
const PERSONAS = 'lienzoPersonas.json'; // id al azar -> números y LID. La página solo conoce el id.
const CARPETA = path.join(U.DATA_DIR, 'lienzo'), ENCHUFE = path.join(CARPETA, 'enchufe.sock'); // fuera de tmp: ahí se borra todo cada vez que otro proceso carga lib/utils
let hijo = null, publicado = null, abriendo = null, fallos = 0, fin = false;
const esperan = new Map();

function abrir() {
  fs.mkdirSync(CARPETA, { recursive: true });
  return abriendo ||= new Promise((bien, mal) => {
    const p = hijo = fork(path.join(__dirname, 'lienzo-servidor.js'), [CARPETA, ENCHUFE], { execArgv: ['--max-old-space-size=1024', '--disable-warning=ExperimentalWarning'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TZ: process.env.TZ } }); // sin las claves del bot
    const desde = Date.now();
    p.on('message', m => { if (m.listo) { repasar(); bien(); } else if (m.entro) buscarFoto(m.entro).catch(() => {}); else if (m.enviar) enviarCopia().then(r => p.connected && p.send({ enviado: r })); else { esperan.get(m.r)?.(m); esperan.delete(m.r); } });
    p.on('error', mal);
    p.on('exit', () => {
      mal(new Error('el lienzo se cerró')); if (hijo === p) hijo = abriendo = null; if (fin) return;
      fallos = Date.now() - desde > 60e3 ? 0 : fallos + 1; console.error('[LIENZO] se cerró; lo vuelvo a abrir');
      setTimeout(() => { if (!fin && publicado) abrir().catch(() => {}); }, Math.min(60e3, 1000 * 2 ** fallos)).unref();
    });
  });
}
const preguntar = (x, ms = 8000) => new Promise((bien, mal) => { const r = randomBytes(6).toString('hex'), t = setTimeout(() => { esperan.delete(r); mal(new Error('el lienzo no contestó')); }, ms); esperan.set(r, m => { clearTimeout(t); bien(m); }); hijo.send({ r, ...x }); });

const destino = req => ({ socketPath: ENCHUFE, method: req.method, path: req.url, headers: req.headers });
function pasar(req, res) {
  const q = http.request(destino(req), r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
  q.on('error', () => { if (res.headersSent) return res.destroy(); res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' }); res.end('El lienzo se está abriendo. Recarga en unos segundos.'); });
  res.on('close', () => q.destroy()); req.pipe(q);
}
function pasarEnVivo(req, conexion, cabeza) {
  const q = http.request(destino(req));
  q.on('upgrade', (r, otra, primera) => {
    conexion.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    if (primera.length) conexion.write(primera); if (cabeza.length) otra.write(cabeza);
    conexion.setTimeout(0); conexion.setNoDelay(true); otra.pipe(conexion).pipe(otra);
    for (const [a, b] of [[conexion, otra], [otra, conexion]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
  });
  q.on('response', r => { conexion.end(`HTTP/1.1 ${r.statusCode} X\r\nConnection: close\r\n\r\n`); r.resume(); });
  q.on('error', () => conexion.destroy()); q.end();
}

// Lo enciende el bot al arrancar: la dirección es fija, así que quien ya entró puede volver cuando quiera
async function iniciar() {
  if (!Dominio.activo()) return false;
  const url = Dominio.direccion('lienzo'); if (publicado?.url !== url) { publicado?.cerrar(); publicado = Dominio.servir('lienzo', pasar, pasarEnVivo); }
  await abrir(); return true;
}
const conRol = f => Object.entries(U.loadJSON(PERSONAS, {})).filter(([, p]) => f(...p.ids)).map(([id]) => id);
const repasar = () => { if (hijo?.connected) hijo.send({ roles: { staff: conRol(U.isBotOwner), duena: conRol(U.esPrincipalVerdadera) } }); };
setInterval(repasar, 10 * 60e3).unref();

// El número de verdad, nunca el LID. México se guarda con 521, pero se escribe +52.
function telefono(ids) { const j = ids.find(x => /^\d{7,15}@s\.whatsapp\.net$/.test(x)); return j ? `+${j.split('@')[0].replace(/^521(\d{10})$/, '52$1')}` : ''; }

// Foto de perfil, como mucho una vez al día por persona. Si no la deja ver, la página pone sus iniciales.
let ultimoSock = null; const fotos = new Map();
async function buscarFoto(id, sock = ultimoSock) {
  const p = U.loadJSON(PERSONAS, {})[id]; if (!p || !sock?.profilePictureUrl || Date.now() - (fotos.get(id) || 0) < 24 * 3600e3) return; fotos.set(id, Date.now());
  let url = null, sinFoto = false; for (const j of p.ids) { try { url = await sock.profilePictureUrl(j, 'image'); } catch (e) { sinFoto ||= [401, 403, 404].includes(e?.output?.statusCode ?? e?.data); } if (url) break; }
  if (!url) { if (sinFoto) mandarFoto(id, null); else fotos.delete(id); return; }
  try { const r = await fetch(url, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); mandarFoto(id, await sharp(Buffer.from(await r.arrayBuffer())).resize(160, 160, { fit: 'cover' }).webp({ quality: 82 }).toBuffer()); } catch (e) { fotos.delete(id); console.error('[LIENZO] foto', e.message); }
}
const mandarFoto = (id, b) => { if (hijo?.connected) hijo.send({ foto: id, b: b && b.toString('base64') }); };

/* ---- Copia semanal al privado de la dueña: así sobrevive aunque se pierda el servidor ---- */
const ENVIO = 'lienzoEnvio.json', SEMANA = 7 * 24 * 3600e3, TOPE_ENVIO = 300e6; let obtenerSock = () => null, enviando = null;
const preparar = obtener => { obtenerSock = obtener; };
const enviarCopia = () => enviando ||= mandarCopia().catch(e => { console.error('[LIENZO] envío', e.message); return 'No la pude mandar. Prueba otra vez en un rato.'; }).finally(() => { enviando = null; });
async function mandarCopia() {
  const sock = obtenerSock(); if (!sock || !hijo?.connected) return 'WhatsApp no está conectado ahora mismo.'; let jid = null;
  for (const num of U.listarPrincipal()) { const [r] = await sock.onWhatsApp(num).catch(() => null) || []; if (r?.exists) { jid = r.jid; break; } } // también guarda su LID: solo se escribe al teléfono
  if (!jid) return 'No encontré el número de la dueña.';
  const q = await preguntar({ empaquetar: 1 }, 5 * 60e3); if (q.error) throw new Error(q.error); if (q.vacio) return 'El lienzo todavía está vacío.';
  try {
    const cabe = q.peso <= TOPE_ENVIO, mb = `${(q.peso / 1e6).toFixed(1).replace('.', ',')} MB`;
    await sock.sendMessage(jid, { image: fs.readFileSync(q.foto), caption: U.aPrefijo(`🎨 *Copia del lienzo*\nAsí está hoy.${cabe ? ' Debajo va la copia completa: guárdala, sirve para recuperarlo si se pierde el servidor.' : `\n\n⚠️ La copia completa pesa ${mb} y es demasiado para WhatsApp. En el servidor sigue guardada.`}`) });
    if (cabe) await sock.sendMessage(jid, { document: { url: q.tar }, fileName: `lienzo-${q.id.slice(0, 10)}.tar`, mimetype: 'application/x-tar' });
    U.saveJSON(ENVIO, { t: Date.now() }); return cabe ? 'Te la mandé a tu privado de WhatsApp' : `Pesa ${mb}: te mandé solo la foto`;
  } finally { for (const f of [q.tar, q.foto]) fs.rmSync(f, { force: true }); }
}
let proximo = 0; // si falla, se vuelve a intentar a la hora
const semanal = () => { if (!hijo?.connected || !obtenerSock() || Date.now() < proximo || Date.now() - (U.loadJSON(ENVIO, {}).t || 0) < SEMANA) return; proximo = Date.now() + 3600e3; return enviarCopia(); };
setInterval(() => { semanal()?.catch(() => {}); }, 10 * 60e3).unref();

async function identificar(jids, ...socks) {
  ultimoSock = socks.find(Boolean) || ultimoSock;
  const ids = await Perfiles.identidades(jids, ...socks); if (!ids.length) return null;
  const personas = U.loadJSON(PERSONAS, {}), [id = randomBytes(8).toString('hex')] = Object.keys(personas).filter(k => personas[k].ids.some(j => ids.includes(j)));
  personas[id] = { ids: [...new Set([...(personas[id]?.ids || []), ...ids])] }; U.saveJSON(PERSONAS, personas); return { id, ids: personas[id].ids };
}
async function enlace({ id, ids }, nombre) {
  if (!await iniciar()) return null; const r = await preguntar({ invitar: { u: id, nombre: nombreLimpio(nombre) || nombreLimpio(Nombres.conocido(...ids)), tel: telefono(ids), staff: U.isBotOwner(...ids), duena: U.esPrincipalVerdadera(...ids) } });
  buscarFoto(id).catch(() => {});
  return { url: `${publicado.url}#clave=${r.clave}`, vetado: r.no };
}
// Cómo va: la foto entera, quiénes pintaron lo último y cuántos hay dentro. null si no está encendido.
async function comoVa() { if (!await iniciar()) return null; const q = await preguntar({ comoVa: 1 }, 40e3); if (q.error) throw new Error(q.error); return { ...q, foto: q.foto && Buffer.from(q.foto, 'base64') }; }
// Antes de reiniciar el bot: avisa a quien esté pintando y espera a que quede todo guardado. Nunca impide el reinicio.
const avisarReinicio = async () => { if (hijo?.connected) await preguntar({ reiniciar: 1 }, 20000).catch(e => console.error('[LIENZO] reinicio', e.message)); };
function cerrar() { fin = true; publicado?.cerrar(); publicado = null; hijo?.kill(); }

module.exports = { iniciar, identificar, enlace, cerrar, telefono, preparar, enviarCopia, semanal, comoVa, avisarReinicio };
