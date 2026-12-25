const fs = require('node:fs');
const { randomInt } = require('node:crypto');
const { crearSitio, ErrorSitio, json, leerCuerpo, leerJson } = require('./sitio');
const A = require('./administracion');
const Perfiles = require('./scustom-perfiles');
const U = require('./utils');

// Página de !administracion para admins de comunidades y grupos. Sitio aparte del panel de la dueña.
// Abrir el enlace no basta: la página enseña un código y no sirve ningún dato hasta que la misma cuenta
// de WhatsApp que pidió el enlace lo escribe en el chat. Así un enlace reenviado o visto por otro no da acceso.
const CODIGO_MS = 5 * 60 * 1000;
const MAX_FALLOS = 5;
const MAX_CODIGOS = 10;
const MAX_FOTO = 8 * 1024 * 1024;
const POR_MINUTO = { GET: 90, POST: 40 };
const TIPOS = { s: 'image/webp', a: 'audio/ogg', i: 'image/jpeg' };

let plugins = new Map();
let getSock = () => null;
const personas = new Map(); // clave de sesión -> { ids, nombre, uso }
const opciones = { pausaMs: 300 };

const nuevoCodigo = datos => Object.assign(datos, { codigo: String(randomInt(1e6)).padStart(6, '0'), hasta: Date.now() + CODIGO_MS, fallos: 0, pedidos: (datos.pedidos || 0) + 1 });

function limitar(p, metodo) {
  const minuto = Math.floor(Date.now() / 60000);
  if (p.uso?.minuto !== minuto) p.uso = { minuto, GET: 0, POST: 0 };
  if (++p.uso[metodo] > POR_MINUTO[metodo]) throw new ErrorSitio('Vas muy rápido. Espera un minuto y sigue.');
}

async function atender({ req, res, pathname, searchParams, quien, sesion }) {
  const yo = personas.get(quien);
  const metodo = req.method;
  if (!yo || !['GET', 'POST'].includes(metodo)) return;
  const ruta = `${metodo} ${pathname}`;
  const { datos } = sesion;

  if (!datos.confirmada) {
    if (ruta === 'POST /api/codigo') {
      if (datos.pedidos >= MAX_CODIGOS) { sitio.echar(quien); return json(res, 401, { error: 'Pediste demasiados códigos.' }); }
      nuevoCodigo(datos);
    } else if (ruta === 'GET /api/estado') {
      if (!datos.codigo) nuevoCodigo(datos);
    } else return json(res, 403, { error: 'Falta confirmar que eres tú.', confirmar: true });
    const vence = datos.hasta - Date.now();
    return json(res, 200, { confirmada: false, codigo: vence > 0 ? datos.codigo : null, vence: Math.max(0, vence), prefijo: U.getPrefix() });
  }

  const sock = getSock();
  if (!sock) throw new ErrorSitio('El bot se está reconectando a WhatsApp. Prueba en un momento.');
  limitar(yo, metodo);
  const id = searchParams.get('id');
  try {
    if (ruta === 'GET /api/estado') {
      if (id) await A.permiso(sock, yo.ids, id);
      return json(res, 200, { confirmada: true });
    }
    if (ruta === 'GET /api/inicio') {
      const todo = await A.alcance(sock, yo.ids);
      if (!todo.comunidades.length && !todo.grupos.length) {
        sitio.echar(quien);
        return json(res, 401, { error: 'Ya no eres admin de ninguna comunidad ni grupo donde esté el bot.' });
      }
      return json(res, 200, { yo: yo.nombre, prefijo: U.getPrefix(), ...todo });
    }
    const leer = {
      '/api/grupo': p => { if (p.com) throw new A.ErrorPermiso('Eso no es un grupo.'); return A.leerGrupo(sock, yo.ids, p); },
      '/api/comunidad': p => { if (!p.com) throw new A.ErrorPermiso('Eso no es una comunidad.'); return A.leerComunidad(sock, yo.ids, p); },
      '/api/solicitudes': p => A.solicitudes(sock, p),
      '/api/actividad': p => (p.com ? null : A.actividad(p, searchParams.get('dias') === '30' ? 30 : 7)),
      '/api/baneados': p => (p.com ? [] : A.baneados(p)),
      '/api/registro': p => A.leerRegistro(p),
    }[pathname];
    if (metodo === 'GET' && leer) return json(res, 200, await leer(await A.permiso(sock, yo.ids, id)));
    if (metodo === 'GET' && pathname.startsWith('/media/')) {
      const p = await A.permiso(sock, yo.ids, id);
      const archivo = p.com ? null : A.mediaDe(p, pathname.slice(1));
      if (!archivo) return;
      const cuerpo = await fs.promises.readFile(archivo);
      res.writeHead(200, { 'Content-Type': TIPOS[pathname.split('/')[2]] });
      return res.end(cuerpo);
    }
    if (metodo !== 'POST') return;
    if (pathname === '/api/foto') {
      const cuerpo = await leerCuerpo(req, MAX_FOTO, 'La imagen pesa demasiado (máximo 8 MB).');
      await A.cambiarFoto(sock, await A.permiso(sock, yo.ids, id), yo, cuerpo);
      return json(res, 200, { r: 'Foto cambiada.' });
    }
    if (pathname !== '/api/accion' && pathname !== '/api/guardar') return;
    const d = await leerJson(req);
    // El permiso se mira después de leer la petición, justo antes de actuar
    const p = await A.permiso(sock, yo.ids, id);
    if (pathname === '/api/accion') return json(res, 200, await A.hacer(sock, p, yo, d, opciones));
    await A.guardar(sock, plugins, p, yo, d);
    return json(res, 200, { r: 'Guardado.' });
  } catch (e) {
    if (e instanceof A.ErrorPermiso) A.olvidarLista(); // la lista de inicio tampoco puede quedarse vieja
    if (e instanceof A.ErrorPermiso) return json(res, 403, { error: e.message, fuera: true });
    throw e;
  }
}

const sitio = crearSitio({
  etiqueta: 'ADMINISTRACION',
  cookie: '__Host-administracion',
  pagina: 'administracion.html',
  maxSesiones: 40,
  duracionMs: 3 * 60 * 60 * 1000,
  vale: quien => personas.has(quien),
  atender,
  alCerrar: () => personas.clear(),
});

const claveDe = ids => [...personas].find(([, p]) => p.ids.some(j => ids.includes(j)))?.[0];

// Todos los identificadores de quien escribió el mensaje (WhatsApp garantiza el remitente)
const identificar = (jids, sock) => Perfiles.identidades(jids, getSock(), sock);

async function enlace(ids, nombre) {
  const anterior = claveDe(ids);
  if (anterior) sitio.echar(anterior); // un enlace nuevo cierra lo que hubiera abierto
  const quien = anterior || ids.find(j => j.endsWith('@lid')) || ids[0];
  const poner = () => personas.set(quien, { ids, nombre: String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 40) });
  poner();
  try {
    const url = await sitio.enlace(quien);
    poner(); // por si el sitio se cerró mientras se preparaba
    return url;
  } catch (e) { personas.delete(quien); throw e; }
}

const navegador = ua => {
  const donde = /android/i.test(ua) ? 'Android' : /iphone|ipad/i.test(ua) ? 'iPhone' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'un dispositivo desconocido';
  const con = /edg/i.test(ua) ? 'Edge' : /firefox|fxios/i.test(ua) ? 'Firefox' : /opr\//i.test(ua) ? 'Opera' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'un navegador';
  return `${con} en ${donde}`;
};

// Código escrito en WhatsApp → { estado: 'ok' | 'ya' | 'nada' | 'caducado' | 'mal' | 'cerrada', desde }
function confirmar(ids, codigo) {
  const quien = claveDe(ids);
  const s = quien && sitio.sesiones(quien)[0];
  if (!s) return { estado: 'nada' };
  if (s.datos.confirmada) return { estado: 'ya' };
  if (!s.datos.codigo || s.datos.hasta <= Date.now()) return { estado: 'caducado' };
  if (s.datos.codigo !== codigo) {
    if (++s.datos.fallos < MAX_FALLOS) return { estado: 'mal' };
    sitio.echar(quien);
    return { estado: 'cerrada' };
  }
  s.datos.codigo = null;
  s.datos.confirmada = true;
  return { estado: 'ok', desde: navegador(s.cliente) };
}

function salir(ids) {
  const quien = claveDe(ids);
  if (!quien) return false;
  const habia = sitio.echar(quien);
  personas.delete(quien);
  return habia;
}

module.exports = {
  preparar(p, f) { plugins = p; getSock = f; },
  identificar, enlace, confirmar, salir, opciones,
  alcance: ids => A.alcance(getSock(), ids),
  abierto: sitio.abierto, cerrar: sitio.cerrar,
};
