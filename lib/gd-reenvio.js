const https = require('node:https');

// gd.x → servicio gd-niveles (proceso aparte, /root/gd-niveles). Solo pasa los datos de un lado a otro: ni los guarda ni los registra.
const destino = { host: '127.0.0.1', port: 8443, ca: undefined };
const PASAN = ['authorization', 'content-length', 'content-type'];
const VUELVEN = ['content-length', 'content-type', 'cache-control'];
const elegir = (cabeceras, cuales) => Object.fromEntries(cuales.filter(c => cabeceras[c] !== undefined).map(c => [c, cabeceras[c]]));

module.exports = function reenviar(req, res, host) {
  let contestado = false;
  const falla = () => {
    if (contestado || res.destroyed) return;
    contestado = true;
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
    res.end('{"error":"el servicio no responde"}');
  };
  // servername: el certificado se comprueba con el nombre del dominio, no con 127.0.0.1
  const ida = https.request({ ...destino, servername: host, method: req.method, path: req.url, agent: false, headers: { ...elegir(req.headers, PASAN), host } }, vuelta => {
    if (contestado) return vuelta.destroy();
    contestado = true;
    const cabeceras = elegir(vuelta.headers, VUELVEN);
    if (!req.complete) cabeceras.Connection = 'close'; // rechazado antes de recibir el archivo entero
    res.writeHead(vuelta.statusCode, cabeceras);
    vuelta.on('error', () => res.destroy());
    vuelta.pipe(res);
  });
  ida.setTimeout(120000, () => ida.destroy(new Error('sin respuesta')));
  ida.on('error', falla);
  req.on('error', () => ida.destroy());
  res.on('error', () => ida.destroy());
  res.on('close', () => ida.destroy()); // quien pedía se fue, o ya está todo
  req.pipe(ida);
};
module.exports.destino = destino;
