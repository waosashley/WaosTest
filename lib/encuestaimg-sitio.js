const { randomBytes } = require('node:crypto');
const { crearSitio, ErrorSitio, json, leerCuerpo, leerJson } = require('./sitio');
const A = require('./administracion');
const EncuestaImg = require('./encuestaimg');
const Perfiles = require('./scustom-perfiles');

// Página para armar encuestas con imágenes (!encuestaimg). Aparte de !administracion porque aquí se entra solo con el enlace,
// sin código: con esta sesión únicamente se pueden enviar encuestas, y el permiso se le pregunta a WhatsApp en cada envío.
const MAX_FOTO = 8 * 1024 * 1024;
const MAX_FOTOS = 16; // por sesión; solo se guardan en memoria
const POR_MINUTO = { GET: 60, POST: 40 };

let getSock = () => null;
const personas = new Map(); // clave de sesión -> { ids, nombre, uso }

const destinos = async (sock, ids) => A.destinos(sock, ids, await A.alcance(sock, ids));

async function atender({ req, res, pathname, searchParams, quien, sesion }) {
  const yo = personas.get(quien), metodo = req.method;
  if (!yo || !['GET', 'POST'].includes(metodo)) return;
  const minuto = Math.floor(Date.now() / 60000);
  if (yo.uso?.minuto !== minuto) yo.uso = { minuto, GET: 0, POST: 0 };
  if (++yo.uso[metodo] > POR_MINUTO[metodo]) throw new ErrorSitio('Vas muy rápido. Espera un minuto y sigue.');
  const ruta = `${metodo} ${pathname}`, { datos } = sesion;

  if (ruta === 'GET /api/personaje') {
    const i = searchParams.get('i'), foto = /^\d$/.test(i || '') && await EncuestaImg.personaje(Number(i));
    if (!foto) return;
    res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    return res.end(foto);
  }
  if (ruta === 'POST /api/foto') {
    const cuerpo = await leerCuerpo(req, MAX_FOTO, 'La imagen pesa demasiado (máximo 8 MB).');
    const foto = await EncuestaImg.prepararFoto(cuerpo).catch(() => { throw new ErrorSitio('Ese archivo no es una imagen que se pueda usar.'); });
    const fotos = (datos.fotos ||= new Map()), clave = randomBytes(8).toString('hex');
    fotos.set(clave, foto);
    if (fotos.size > MAX_FOTOS) fotos.delete(fotos.keys().next().value);
    return json(res, 200, { foto: clave });
  }

  const sock = getSock();
  if (!sock) throw new ErrorSitio('El bot se está reconectando a WhatsApp. Prueba en un momento.');
  if (ruta === 'GET /api/inicio') {
    const grupos = await destinos(sock, yo.ids);
    if (!grupos.length) {
      sitio.echar(quien);
      return json(res, 401, { error: 'Ya no eres admin de ningún grupo donde esté el bot.' });
    }
    return json(res, 200, { grupos, personajes: EncuestaImg.PERSONAJES });
  }
  if (ruta === 'POST /api/enviar') {
    const d = await leerJson(req, 20e3);
    try {
      const r = await A.enviarEncuesta(sock, await A.permisoEncuesta(sock, yo.ids, d.grupo), yo, d, datos.fotos || new Map());
      datos.fotos?.clear();
      return json(res, 200, r);
    } catch (e) {
      if (!(e instanceof A.ErrorPermiso)) throw e;
      A.olvidarLista();
      return json(res, 403, { error: e.message });
    }
  }
}

const sitio = crearSitio({
  etiqueta: 'ENCUESTAIMG',
  subdominio: 'encuestas',
  cookie: '__Host-encuestas',
  pagina: 'encuesta.html',
  maxSesiones: 20,
  duracionMs: 2 * 60 * 60 * 1000,
  vale: quien => personas.has(quien),
  atender,
  alCerrar: () => personas.clear(),
});

async function enlace(ids, nombre) {
  const quien = [...personas].find(([, p]) => p.ids.some(j => ids.includes(j)))?.[0] || ids.find(j => j.endsWith('@lid')) || ids[0];
  const poner = () => personas.set(quien, { ...personas.get(quien), ids, nombre: String(nombre || '').replace(/\s+/g, ' ').trim().slice(0, 40) });
  poner();
  const url = await sitio.enlace(quien);
  poner(); // por si el sitio se cerró mientras se preparaba
  return url;
}

module.exports = {
  preparar(f) { getSock = f; },
  identificar: (jids, sock) => Perfiles.identidades(jids, getSock(), sock),
  destinos: ids => destinos(getSock(), ids),
  enlace, cerrar: sitio.cerrar, abierto: sitio.abierto, rapido: sitio.rapido,
};
