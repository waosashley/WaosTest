const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { crearSitio, json } = require('./sitio');

const ejecutar = promisify(execFile);

// Terminal web de !glm: página (xterm.js) ← WebSocket ← pty-puente.py ← tmux ← glm.
// glm vive en un tmux propio, aparte del bot: cerrar la página o reiniciar el bot no corta la conversación.
// Desde SSH se entra a la misma con: tmux -L bot-glm attach
const SOCKET = process.env.GLM_TMUX || 'bot-glm';
const GLM = process.env.GLM_BIN || '/usr/local/bin/glm';
const DUENA = 'duena'; // solo entra ella: un enlace nuevo cierra la página anterior
const MAX_SIN_ENVIAR = 1024 * 1024;
const FIN = { glm: 4002, fallo: 4003 };

// glm puede ejecutar comandos: no hereda las claves de API del bot
const entorno = () => ({
  PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER || 'root', SHELL: '/bin/bash',
  LANG: /utf-?8/i.test(process.env.LANG || '') ? process.env.LANG : 'C.UTF-8', TERM: 'xterm-256color', COLORTERM: 'truecolor',
});
const TMUX = ['-u', '-L', SOCKET, '-f', path.join(__dirname, 'glm-tmux.conf')];
const tmux = (...args) => ejecutar('tmux', [...TMUX, ...args], { env: entorno(), timeout: 10000 });
const viva = () => tmux('has-session', '-t', '=glm').then(() => true, () => false);

let abriendo = null;
// Sigue la última conversación. Si no se puede (no hay, o está abierta en otra terminal), empieza una nueva.
function asegurar() {
  abriendo ||= (async () => {
    if (!await viva()) await tmux('new-session', '-d', '-s', 'glm', '-x', '100', '-y', '30', `'${GLM}' --continue || exec '${GLM}'`);
  })().finally(() => { abriendo = null; });
  return abriendo;
}

const entre = (n, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(n)) || min));
const trama = (tipo, datos) => {
  const cabeza = Buffer.alloc(5);
  cabeza.writeUInt8(tipo, 0);
  cabeza.writeUInt32BE(datos.length, 1);
  return Buffer.concat([cabeza, datos]);
};

// La página manda las teclas en binario, y en JSON su tamaño { c, f } o cuánto subir o bajar { s }
function conectar(ws, { usar }) {
  let puente = null, historial = false, cola = Promise.resolve();
  const enviar = datos => { if (puente?.stdin.writable) puente.stdin.write(datos); };

  async function medir({ c, f }) {
    const columnas = entre(c, 20, 500), filas = entre(f, 5, 200);
    if (puente) {
      const t = Buffer.alloc(4);
      t.writeUInt16BE(columnas, 0);
      t.writeUInt16BE(filas, 2);
      return enviar(trama(1, t));
    }
    await asegurar();
    if (ws.readyState !== ws.OPEN) return;
    puente = spawn('python3', ['-I', path.join(__dirname, 'pty-puente.py'), columnas, filas, 'tmux', ...TMUX, 'attach-session', '-t', '=glm'].map(String), { env: entorno(), stdio: ['pipe', 'pipe', 'ignore'] });
    puente.stdin.on('error', () => {});
    puente.on('error', e => { console.error('[GLM]', e.message); ws.close(FIN.fallo); });
    puente.on('close', async () => ws.close(await viva() ? FIN.fallo : FIN.glm));
    puente.stdout.on('data', d => {
      ws.send(d, () => { if (ws.bufferedAmount < MAX_SIN_ENVIAR) puente.stdout.resume(); });
      if (ws.bufferedAmount >= MAX_SIN_ENVIAR) puente.stdout.pause();
    });
  }

  async function mover(s) {
    const lineas = entre(Math.abs(s), 1, 200);
    // glm tiene su propio desplazamiento: se le mandan vueltas de rueda. Para lo demás, el historial de tmux
    const { stdout } = await tmux('display-message', '-p', '-t', '=glm:', '#{mouse_any_flag}');
    if (stdout.trim() === '1') return tmux('send-keys', '-t', '=glm:', '-l', `\x1b[<${s < 0 ? 64 : 65};5;5M`.repeat(Math.ceil(lineas / 3)));
    if (s < 0 && !historial) { await tmux('copy-mode', '-e', '-t', '=glm:'); historial = true; }
    if (historial) await tmux('send-keys', '-t', '=glm:', '-X', '-N', String(lineas), s < 0 ? 'scroll-up' : 'scroll-down').catch(() => { historial = false; }); // al llegar abajo sale solo
  }

  async function recibir(datos, binario) {
    if (binario) {
      usar();
      if (historial) { historial = false; await tmux('send-keys', '-t', '=glm:', '-X', 'cancel').catch(() => {}); }
      return enviar(trama(0, datos));
    }
    const m = JSON.parse(datos.toString());
    if (m.c && m.f) return medir(m);
    if (puente && Number(m.s)) return mover(Number(m.s));
  }

  // En orden: una tecla no puede adelantar a lo que llegó antes
  ws.on('message', (datos, binario) => {
    cola = cola.then(() => recibir(datos, binario)).catch(e => {
      console.error('[GLM]', String(e.stderr || e.message).trim().slice(0, 300));
      if (!puente) ws.close(FIN.fallo);
    });
  });
  ws.on('close', () => { puente?.stdin.end(); puente?.stdout.resume(); });
}

const sitio = crearSitio({
  etiqueta: 'GLM', subdominio: 'glm', cookie: '__Host-glm', pagina: 'glm.html', enVivo: conectar,
  atender: ({ pathname, res }) => { if (pathname === '/api/estado') json(res, 200, { ok: true }); },
});

async function enlace() {
  await ejecutar('test', ['-x', GLM]).catch(() => { throw new Error(`no existe ${GLM}`); });
  await asegurar();
  return sitio.enlace(DUENA);
}

// Cierra la página y glm. La conversación queda guardada: el próximo !glm la sigue. Devuelve false si no había nada.
async function detener() {
  const habia = sitio.cerrar();
  return await tmux('kill-session', '-t', '=glm').then(() => true, () => false) || habia;
}

module.exports = { enlace, detener, rapido: sitio.rapido, echar: () => sitio.echar(DUENA) };
