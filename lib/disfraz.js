const fs = require('node:fs');
const path = require('node:path');
const { buffer } = require('node:stream/consumers');
const { pipeline } = require('node:stream/promises');
const { abrirHttp, limitarFlujo } = require('./http-publico');
const { DATA_DIR } = require('./datos');
const U = require('./utils');

// Nombre y foto de perfil prestados mientras dura una llamada. WhatsApp los cambia en todos los chats, no solo para quien contesta.
// Los de verdad se guardan en disco antes de tocar nada: si el bot se apaga a medias, vuelven al conectarse.
// Cada cuenta (bot y subbot) tiene lo suyo, por número: así nunca se le pone a una el perfil de la otra.
const GUARDADO = 'disfraz.json';
const cuenta = sock => U.userNum(sock.user.id);
const rutaFoto = sock => path.join(DATA_DIR, `disfraz-original-${cuenta(sock)}.jpg`);
const MAX_FOTO = 5 * 1024 * 1024;
let cola = Promise.resolve(); // de uno en uno
const enOrden = fn => (cola = cola.catch(() => {}).then(fn));
const pendiente = sock => U.loadJSON(GUARDADO, {})[cuenta(sock)] || {};
function guardar(sock, datos) {
  const todo = U.loadJSON(GUARDADO, {});
  if (Object.keys(datos).length) todo[cuenta(sock)] = datos; else delete todo[cuenta(sock)];
  U.saveJSON(GUARDADO, todo);
}

// La foto actual, tal cual está en WhatsApp; null si no tiene
async function fotoActual(sock) {
  let url;
  try { url = await sock.profilePictureUrl(sock.user.id, 'image', 10_000); } catch (e) {
    if (e?.output?.statusCode === 404) return null;
    throw e;
  }
  if (!url) return null;
  const signal = AbortSignal.timeout(12_000);
  const { res } = await abrirHttp(url, { headers: {}, signal });
  if (res.statusCode !== 200) { res.destroy(); throw new Error(`foto original: HTTP ${res.statusCode}`); }
  return pipeline(res, limitarFlujo(MAX_FOTO).flujo, buffer, { signal });
}

// updateProfilePicture vuelve a comprimir la imagen: con cada llamada se iría estropeando. Aquí va tal cual.
const subirTalCual = (sock, img) => sock.query({
  tag: 'iq', attrs: { to: 's.whatsapp.net', type: 'set', xmlns: 'w:profile:picture' },
  content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }],
});

// → lista con lo que no se pudo cambiar ('nombre', 'foto'). La llamada puede seguir igual.
const poner = (sock, { nombre, foto }) => enOrden(async () => {
  const fallos = [];
  const anterior = pendiente(sock); // si quedó algo sin devolver, lo de verdad es eso y no lo que se ve ahora
  if (foto) {
    try {
      if (!anterior.foto) {
        const original = await fotoActual(sock);
        if (original) fs.writeFileSync(rutaFoto(sock), original, { mode: 0o600 });
        anterior.foto = original ? 'archivo' : 'ninguna';
        guardar(sock, anterior);
      }
      await subirTalCual(sock, foto);
    } catch (e) { console.error('[DISFRAZ] foto:', e.message); fallos.push('foto'); }
  }
  if (nombre) {
    try {
      if (!anterior.nombre) {
        anterior.nombre = sock.authState?.creds?.me?.name || sock.user?.name;
        if (!anterior.nombre) throw new Error('no se sabe el nombre original');
        guardar(sock, anterior);
      }
      await sock.updateProfileName(nombre);
    } catch (e) { console.error('[DISFRAZ] nombre:', e.message); fallos.push('nombre'); }
  }
  return fallos;
});

// Devuelve lo que falte por devolver. → true si ya está todo como antes
const quitar = sock => enOrden(async () => {
  const resto = pendiente(sock);
  if (resto.nombre) {
    try { await sock.updateProfileName(resto.nombre); delete resto.nombre; guardar(sock, resto); } catch (e) { console.error('[DISFRAZ] devolver nombre:', e.message); }
  }
  if (resto.foto) {
    try {
      if (resto.foto === 'archivo') await subirTalCual(sock, fs.readFileSync(rutaFoto(sock))); else await sock.removeProfilePicture(sock.user.id);
      delete resto.foto;
      guardar(sock, resto);
      fs.rmSync(rutaFoto(sock), { force: true });
    } catch (e) { console.error('[DISFRAZ] devolver foto:', e.message); }
  }
  return !resto.nombre && !resto.foto;
});

const REINTENTOS_MS = [5_000, 30_000, 120_000, 600_000];
// Al terminar la llamada y al conectarse. Si WhatsApp no deja, insiste; parar(): ya hay otra llamada que usa el disfraz.
async function devolver(getSock, parar = () => false, esperas = REINTENTOS_MS) {
  for (const ms of [0, ...esperas]) {
    if (ms) await new Promise(r => setTimeout(r, ms).unref());
    if (parar()) return false;
    const sock = getSock();
    if (sock && await quitar(sock)) return true;
  }
  return false;
}

module.exports = { poner, quitar, devolver, pendiente };
