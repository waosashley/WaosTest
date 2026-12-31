const { crearSitio, ErrorSitio, json, leerJson } = require('./sitio');
const A = require('./administracion');
const Nombres = require('./nombres');
const PClub = require('./pclub');
const Perfiles = require('./scustom-perfiles');
const U = require('./utils');

// Página de !pclub web: montar un escenario en un grupo. Se entra solo con el enlace, como en !encuestaimg: con esta sesión
// únicamente se manejan escenarios, y el permiso se le pregunta a WhatsApp cada vez.
const POR_MINUTO = { GET: 60, POST: 20 };
const { Escenario } = PClub;

let getSock = () => null;
const personas = new Map(); // clave de sesión -> { ids, nombre, grupo, senderJid, senderPn, uso }

// Grupos que administra y donde un owner ya activó !pclub: cada respuesta gasta saldo
const sirve = (id, ids) => PClub.activo(id) && (!U.blockedCmds[id]?.includes('pclub') || U.isBotOwner(...ids));
const destinos = async (sock, ids) => (await A.destinos(sock, ids, await A.alcance(sock, ids))).filter(g => sirve(g.id, ids));

const idsDe = p => [p.id, p.lid, p.phoneNumber].filter(Boolean).map(A.jidUsuario);

function reparto() {
  const elenco = Object.keys(PClub.PERSONAJES).map(n => ({ n, voz: !!PClub.VOCES[n], club: true }));
  return [...elenco, ...PClub.DE_FUERA().map(v => ({ n: v.nombre, voz: true, de: v.origen }))];
}

function estadoDe(grupo, meta) {
  const e = Escenario.guardado(grupo), vivo = Escenario.vivo(grupo);
  const miembros = meta.participants.map(p => ({ id: p.id, n: PClub.nombreRegistrado(...idsDe(p)) || Nombres.conocido(...idsDe(p)) })).filter(p => p.n)
    .sort((a, b) => a.n.localeCompare(b.n, 'es'));
  const quien = ids => meta.participants.find(p => idsDe(p).some(j => ids?.includes(j)))?.id;
  return {
    audio: PClub.conAudio(grupo), miembros, hasta: vivo?.hasta || 0,
    escenario: e && { contexto: e.contexto, papeles: e.papeles, personas: e.personas.map(p => ({ nombre: p.nombre, papel: p.papel, id: quien(p.ids) || '' })), entran: e.entran, horas: e.horas },
  };
}

async function atender({ req, res, pathname, searchParams, quien }) {
  const yo = personas.get(quien), metodo = req.method;
  if (!yo || !['GET', 'POST'].includes(metodo)) return;
  const minuto = Math.floor(Date.now() / 60000);
  if (yo.uso?.minuto !== minuto) yo.uso = { minuto, GET: 0, POST: 0 };
  if (++yo.uso[metodo] > POR_MINUTO[metodo]) throw new ErrorSitio('Vas muy rápido. Espera un minuto y sigue.');
  const ruta = `${metodo} ${pathname}`;
  const sock = getSock();
  if (!sock) throw new ErrorSitio('El bot se está reconectando a WhatsApp. Prueba en un momento.');

  if (ruta === 'GET /api/inicio') {
    const grupos = await destinos(sock, yo.ids);
    if (!grupos.length) {
      sitio.echar(quien);
      return json(res, 401, { error: 'Ya no eres admin de ningún grupo con The P-Club activado.' });
    }
    return json(res, 200, { grupos, grupo: yo.grupo, personajes: reparto(), limites: Escenario.LIMITES, horas: Escenario.HORAS, cada: Escenario.CADA });
  }
  if (!['GET /api/grupo', 'POST /api/poner', 'POST /api/terminar'].includes(ruta)) return;
  try {
    const d = metodo === 'POST' ? await leerJson(req, 20e3) : { grupo: searchParams.get('g') };
    const { meta } = await A.permisoEncuesta(sock, yo.ids, d.grupo);
    if (!sirve(meta.id, yo.ids)) throw new ErrorSitio('The P-Club está apagado en ese grupo. Un owner puede activarlo con !pclub on.');
    if (ruta === 'GET /api/grupo') return json(res, 200, estadoDe(meta.id, meta));
    if (ruta === 'POST /api/terminar') {
      Escenario.terminar(meta.id);
      return json(res, 200, { r: 'Escenario terminado. The P-Club vuelve a ser como siempre.', ...estadoDe(meta.id, meta) });
    }
    // Las personas elegidas de la lista se guardan con sus identificadores, que se sacan del grupo y no de la página
    const gente = Array.isArray(d.personas) ? d.personas.map(p => {
      const m = p?.id && meta.participants.find(x => x.id === p.id);
      return { nombre: p?.nombre, papel: p?.papel, ...(m && { ids: idsDe(m) }) };
    }) : [];
    const e = Escenario.validar({ ...d, personas: gente });
    if (e.error) throw new ErrorSitio(e.error);
    const nuevo = Escenario.poner(meta.id, e);
    if (nuevo && d.abrir) {
      PClub.abrirEscenario({ sock, groupJid: meta.id, senderJid: yo.senderJid, senderPn: yo.senderPn }).catch(err => {
        console.error('[PCLUB-WEB] apertura', err.message);
        return sock.sendMessage(meta.id, { text: U.aPrefijo('🎬 El escenario está listo, pero la presentación falló. Empiecen ustedes con *!pclub <mensaje>*.') });
      }).catch(() => {});
    }
    return json(res, 200, { r: !nuevo ? 'Cambios guardados. Siguen donde iban.' : d.abrir ? '¡Empezó! Lo van a presentar en el grupo en un momento.' : '¡Empezó! Ya pueden hablarles en el grupo.', ...estadoDe(meta.id, meta) });
  } catch (e) {
    if (!(e instanceof A.ErrorPermiso)) throw e;
    A.olvidarLista();
    return json(res, 403, { error: e.message });
  }
}

const sitio = crearSitio({
  etiqueta: 'PCLUB-WEB',
  subdominio: 'pclub',
  cookie: '__Host-pclub',
  pagina: 'pclub.html',
  maxSesiones: 20,
  duracionMs: 2 * 60 * 60 * 1000,
  vale: quien => personas.has(quien),
  atender,
  alCerrar: () => personas.clear(),
});

async function enlace(ids, nombre, grupo, senderJid, senderPn) {
  const quien = [...personas].find(([, p]) => p.ids.some(j => ids.includes(j)))?.[0] || ids.find(j => j.endsWith('@lid')) || ids[0];
  const poner = () => personas.set(quien, { ...personas.get(quien), ids, nombre, grupo, senderJid, senderPn });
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
