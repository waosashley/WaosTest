const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { Transform } = require('node:stream');

const noPublicas = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
]) noPublicas.addSubnet(ip, bits);
for (const [ip, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  noPublicas.addSubnet(ip, bits, 'ipv6');
}
const ipv6Global = new net.BlockList();
ipv6Global.addSubnet('2000::', 3, 'ipv6');

function ipPublica(ip) {
  const version = net.isIP(ip);
  if (version === 4) return !noPublicas.check(ip);
  return version === 6 && ipv6Global.check(ip, 'ipv6') && !noPublicas.check(ip, 'ipv6');
}

function validarUrl(texto) {
  let url;
  try { url = new URL(texto.trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (net.isIP(host) ? !ipPublica(host) : !host.includes('.') || /\.(?:localhost|local|internal)$/i.test(host)) return null;
  return url.toString();
}

function lookupPublico(host, opciones, callback) {
  dns.lookup(host, { ...opciones, all: true }, (error, registros) => {
    if (error) return callback(error);
    if (!registros.length || registros.some(r => !ipPublica(r.address))) {
      return callback(new Error('El destino no tiene una dirección pública permitida.'));
    }
    if (opciones.all) return callback(null, registros);
    return callback(null, registros[0].address, registros[0].family);
  });
}

async function verificarDestino(url) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return;
  await new Promise((resolve, reject) => lookupPublico(host, {}, err => err ? reject(err) : resolve()));
}

async function abrirHttp(texto, { headers, signal }) {
  let siguiente = texto;
  for (let salto = 0; salto <= 5; salto++) {
    const url = validarUrl(siguiente);
    if (!url) throw new Error('El enlace de descarga no apunta a un destino público permitido.');
    const destino = new URL(url);
    const cliente = destino.protocol === 'https:' ? https : http;
    const res = await new Promise((resolve, reject) => {
      // El socket usa la misma resolución DNS que acabamos de validar.
      cliente.get(destino, { headers, signal, lookup: lookupPublico, agent: false }, resolve).on('error', reject);
    });
    if (![301, 302, 303, 307, 308].includes(res.statusCode) || !res.headers.location) return { res, url };
    res.destroy();
    const final = new URL(res.headers.location, url);
    if (final.origin !== destino.origin) {
      const { Cookie, ...sinCookie } = headers;
      headers = sinCookie;
    }
    siguiente = final.href;
  }
  throw new Error('Demasiadas redirecciones en la descarga.');
}

function limitarFlujo(maxBytes) {
  let bytes = 0;
  const flujo = new Transform({
    transform(chunk, encoding, cb) {
      bytes += chunk.length;
      if (bytes > maxBytes) cb(new Error(`La descarga supera el límite de ${maxBytes} bytes.`));
      else cb(null, chunk);
    },
  });
  return { flujo, bytes: () => bytes };
}

module.exports = { validarUrl, verificarDestino, abrirHttp, limitarFlujo };
