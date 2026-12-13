const http = require('http');
const { spawn } = require('child_process');

const CLOUDFLARED = process.env.CLOUDFLARED_BIN || 'cloudflared';
const PATRON_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
const ESPERA_MS = 30000;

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
  const proceso = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${puerto}`]);

  let cerrado = false;
  const cerrar = () => {
    if (cerrado) return;
    cerrado = true;
    proceso.kill();
    servidor.close();
  };

  try {
    const url = await new Promise((resolver, rechazar) => {
      const timer = setTimeout(() => rechazar(new Error('cloudflared no devolvió URL a tiempo')), ESPERA_MS);
      const mirar = chunk => {
        const coincidencia = chunk.toString().match(PATRON_URL);
        if (!coincidencia) return;
        clearTimeout(timer);
        resolver(`${coincidencia[0]}/audio.mp3`);
      };
      proceso.stdout.on('data', mirar);
      proceso.stderr.on('data', mirar);
      proceso.on('error', e => { clearTimeout(timer); rechazar(e); });
      proceso.on('exit', () => { clearTimeout(timer); rechazar(new Error('cloudflared terminó antes de abrir el túnel')); });
    });
    return { url, cerrar };
  } catch (e) {
    cerrar();
    throw e;
  }
}

module.exports = { exponerBuffer };
