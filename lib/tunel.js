const http = require('http');
const { spawn } = require('child_process');

const CLOUDFLARED = process.env.CLOUDFLARED_BIN || 'cloudflared';
const PATRON_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
const ESPERA_MS = 60000;
// La dirección tarda unos segundos en existir. Si se pregunta antes, el «no existe» queda guardado en el DNS y la retrasa hasta un minuto
const PAUSA_DNS_MS = 6000;

// Sirve un buffer por HTTP local y lo expone con un quick tunnel de cloudflared.
// Devuelve { url, cerrar }; hay que llamar cerrar() al terminar.
async function exponerBuffer(buffer, mime) {
  const servidor = http.createServer((req, res) => {
    if (req.method !== 'GET' || !req.url.startsWith('/audio')) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': buffer.length });
    res.end(buffer);
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const puerto = servidor.address().port;
  try {
    const tunel = await abrirTunel(puerto, '/audio.mp3');
    return { url: tunel.url, cerrar: () => { tunel.cerrar(); servidor.close(); } };
  } catch (e) {
    servidor.close();
    throw e;
  }
}

// Expone un puerto local con un quick tunnel y espera a que `ruta` responda.
// Devuelve { url, cerrar, proceso }, con la ruta ya incluida en la url.
async function abrirTunel(puerto, ruta) {
  const proceso = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${puerto}`]);
  const cerrar = () => { proceso.kill(); };

  try {
    const url = await new Promise((resolver, rechazar) => {
      const timer = setTimeout(() => rechazar(new Error('cloudflared no devolvió URL a tiempo')), ESPERA_MS);
      const mirar = chunk => {
        const coincidencia = chunk.toString().match(PATRON_URL);
        if (!coincidencia) return;
        clearTimeout(timer);
        resolver(`${coincidencia[0]}${ruta}`);
      };
      proceso.stdout.on('data', mirar);
      proceso.stderr.on('data', mirar);
      proceso.on('error', e => { clearTimeout(timer); rechazar(e); });
      proceso.on('exit', () => { clearTimeout(timer); rechazar(new Error('cloudflared terminó antes de abrir el túnel')); });
    });
    await new Promise(r => setTimeout(r, PAUSA_DNS_MS));
    await esperarUrl(url);
    return { url, cerrar, proceso };
  } catch (e) {
    cerrar();
    throw e;
  }
}

// Espera a que la URL pública responda, porque el DNS del túnel tarda unos segundos en propagarse.
async function esperarUrl(url) {
  const limite = Date.now() + ESPERA_MS;
  let ultimo = 'sin respuesta';
  while (Date.now() < limite) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      await res.arrayBuffer();
      if (res.ok) return;
      ultimo = `HTTP ${res.status}`;
    } catch (e) {
      ultimo = e.cause?.code || e.message;
    }
    await new Promise(r => setTimeout(r, 5000));
  }
  throw new Error(`la URL del túnel no respondió a tiempo (${url}: ${ultimo})`);
}

module.exports = { exponerBuffer, abrirTunel };
