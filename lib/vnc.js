const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const U = require('./utils');
const { abrirTunel } = require('./tunel');

const NOVNC_DIR = '/usr/share/novnc';
const DURACION_MS = 60 * 60 * 1000;
const RESOLUCION = '1280x720';

// Escritorio remoto temporal: Xvnc (socket privado) ← websockify + noVNC (127.0.0.1) ← túnel HTTPS de cloudflared.
// Solo entra quien tenga la clave de 192 bits del enlace, que es nueva en cada sesión.
let sesion = null; // { procesos, dir, tunel, expira, cerrada, lista }

// Los programas del escritorio no heredan las claves de API del bot
const entorno = extra => ({
  PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER || 'root', SHELL: '/bin/bash',
  LANG: process.env.LANG || 'C.UTF-8', ...extra,
});

function cerrar(s) {
  if (!s || s.cerrada) return false;
  s.cerrada = true;
  clearTimeout(s.temporizador);
  s.tunel?.cerrar();
  for (const p of [...s.procesos].reverse()) p.kill();
  if (s.dir) fs.rmSync(s.dir, { recursive: true, force: true });
  if (sesion === s) sesion = null;
  return true;
}

const comprobar = s => { if (s.cerrada) throw new Error('la sesión se cerró antes de estar lista'); };

// `timeout` cierra el programa y sus hijos aunque el bot muera sin poder limpiarlos.
// Si una pieza termina, se cierra toda la sesión.
function lanzar(s, comando, args, env, stdio = 'ignore') {
  comprobar(s);
  const p = spawn('timeout', ['--kill-after=5', String(DURACION_MS / 1000 + 120), comando, ...args], { env, stdio });
  s.procesos.push(p);
  p.on('error', e => { console.error('[VNC]', comando, e.message); cerrar(s); });
  p.on('exit', codigo => {
    if (!s.cerrada) console.error('[VNC]', comando, 'terminó, código:', codigo);
    cerrar(s);
  });
  return p;
}

function puertoLibre() {
  return new Promise((resolver, rechazar) => {
    const servidor = net.createServer().on('error', rechazar);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => resolver(port));
    });
  });
}

// Xvnc escribe en este descriptor el número de pantalla cuando ya acepta conexiones
function leerPantalla(proceso) {
  return new Promise((resolver, rechazar) => {
    const timer = setTimeout(() => rechazar(new Error('Xvnc no arrancó a tiempo')), 15000);
    let texto = '';
    proceso.stdio[3].on('data', d => {
      texto += d;
      if (texto.includes('\n')) { clearTimeout(timer); resolver(`:${texto.trim()}`); }
    });
    proceso.on('exit', () => { clearTimeout(timer); rechazar(new Error('Xvnc no pudo arrancar')); });
    proceso.on('error', e => { clearTimeout(timer); rechazar(e); });
  });
}

async function abrir(s) {
  s.dir = fs.mkdtempSync(path.join(U.TMP_DIR, 'vnc-')); // solo accesible para el usuario del bot
  const socket = path.join(s.dir, 'rfb');
  const xauth = path.join(s.dir, 'xauth');
  const tokens = path.join(s.dir, 'tokens');
  const clave = randomBytes(24).toString('hex');
  const cookie = randomBytes(16).toString('hex');
  const autorizar = pantalla => execFileSync('xauth', ['-q', '-f', xauth, 'source', '-'], { input: `add ${pantalla} . ${cookie}\n`, stdio: ['pipe', 'ignore', 'ignore'] });
  fs.writeFileSync(tokens, `${clave}: unix_socket:${socket}\n`, { mode: 0o600 });
  autorizar(':0');

  const xvnc = lanzar(s, 'Xvnc', [
    '-displayfd', '3', '-auth', xauth, '-nolisten', 'tcp', '-geometry', RESOLUCION, '-depth', '24', '-s', '0',
    '-rfbport', '-1', '-rfbunixpath', socket, '-SecurityTypes', 'None', '-AlwaysShared',
  ], entorno(), ['ignore', 'ignore', 'ignore', 'pipe']);
  const pantalla = await leerPantalla(xvnc);
  autorizar(pantalla);
  lanzar(s, 'dbus-run-session', ['--', 'xfce4-session'], entorno({ DISPLAY: pantalla, XAUTHORITY: xauth, XDG_SESSION_TYPE: 'x11', XDG_CURRENT_DESKTOP: 'XFCE' }));

  const puerto = await puertoLibre();
  lanzar(s, 'websockify', [
    '--web', NOVNC_DIR, '--file-only', '--token-plugin', 'ReadOnlyTokenFile', '--token-source', tokens, `127.0.0.1:${puerto}`,
  ], entorno());

  const tunel = await abrirTunel(puerto, '/vnc.html');
  s.tunel = tunel;
  if (s.cerrada) tunel.cerrar();
  comprobar(s);
  tunel.proceso.on('exit', () => cerrar(s));
  s.expira = Date.now() + DURACION_MS;
  s.temporizador = setTimeout(() => cerrar(s), DURACION_MS);
  // Los parámetros van tras "#" para que la clave no viaje al pedir la página
  const ruta = encodeURIComponent(`websockify?token=${clave}`);
  return `${tunel.url}#autoconnect=true&reconnect=true&resize=scale&path=${ruta}`;
}

// Abre el escritorio o devuelve el que ya está abierto: { url, restanteMs }
async function iniciar() {
  if (!sesion) {
    const s = { procesos: [], cerrada: false };
    sesion = s;
    s.lista = abrir(s).catch(e => { cerrar(s); throw e; });
  }
  const s = sesion;
  const url = await s.lista;
  comprobar(s);
  return { url, restanteMs: s.expira - Date.now() };
}

// Devuelve false si no había ninguna sesión
const detener = () => cerrar(sesion);
const activa = () => !!sesion;

module.exports = { iniciar, detener, activa };
