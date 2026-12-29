const fs = require('node:fs');
const path = require('node:path');
const { crearSitio, ErrorSitio, json, leerCuerpo, leerJson } = require('./sitio');
const { deepseekPrompt } = require('./deepseek');
const V = require('./videoweb');
const Stickers = require('./videoweb-stickers');
const Fish = require('./fishaudio');
const VozFish = require('./voz-fish');
const { interpretar } = require('./teto-emocion');
const U = require('./utils');
const Perfiles = require('./scustom-perfiles');
const Mutes = require('./mutes');
const BanBot = require('./banbot');
const BotBans = require('./botbans');

// Página del editor de video (!videoeditor). Cada persona solo ve sus archivos y solo puede enviar el resultado
// al grupo donde escribió el comando o a su propio privado.
const POR_MINUTO = { GET: 1000, POST: 400 };
const COMO_VIDEO = 64 * 1024 * 1024; // lo que WhatsApp deja mandar como video; más grande, solo como archivo
const MAX_ENVIO = 200 * 1024 * 1024;
const POR_HORA = { ia: 30, buscar: 60, bajar: 30, oir: 60, stickers: 60, packs: 120, sticker: 120, voz: 30, subs: 12 };

let sockPrincipal = () => null, sockSubbot = () => null;
const personas = new Map(); // clave -> { ids, jid, nombre, grupo: { id, nombre } | null, subbot, uso }

const TIPOS = { '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };

// Con rangos: sin ellos el navegador no puede saltar a un punto del video
function mandar(req, res, ruta, descarga) {
  const total = fs.statSync(ruta).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let a = 0, b = total - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { a = Number(m[1]); if (m[2]) b = Math.min(b, Number(m[2])); } else a = Math.max(0, total - Number(m[2]));
    if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${total}` }); return res.end(); }
  }
  res.setHeader('Cache-Control', 'private, max-age=7200');
  res.writeHead(m ? 206 : 200, {
    'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1,
    ...(m && { 'Content-Range': `bytes ${a}-${b}/${total}` }), ...(descarga && { 'Content-Disposition': `attachment; filename="${descarga}"` }),
  });
  const flujo = fs.createReadStream(ruta, { start: a, end: b });
  flujo.on('error', () => res.destroy());
  res.on('close', () => flujo.destroy());
  flujo.pipe(res);
}

const mismo = (p, ids) => [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).some(j => ids.includes(j.replace(/:\d+(?=@)/, '')));

// Se comprueba al enviar, no al abrir: en medio pudieron silenciar o sacar a la persona
async function puedeEnviar(sock, yo) {
  const g = yo.grupo.id, meta = await sock.groupMetadata(g).catch(() => { throw new ErrorSitio('El bot ya no está en ese grupo.'); });
  const p = meta.participants.find(x => mismo(x, yo.ids));
  if (!p) throw new ErrorSitio('Ya no estás en ese grupo.');
  const comunidad = meta.linkedParent || null;
  if (yo.ids.some(j => Mutes.estaMuteado(g, j, Date.now(), comunidad))) throw new ErrorSitio('Estás silenciado en ese grupo. Puedes descargarlo o mandarlo a tu privado.');
  if (!U.isBotOwner(...yo.ids) && (BotBans.bloqueado(g, ...yo.ids) || yo.ids.some(j => BanBot.buscar(g, comunidad, j)) || U.blockedCmds[g]?.includes('videoeditor'))) throw new ErrorSitio('No puedes usar el bot en ese grupo. Puedes descargar el video.');
  if (meta.announce && !p.admin) throw new ErrorSitio('Ese grupo está cerrado: ahora solo escriben los admins.');
  return p.id;
}

async function enviar(yo, m, d) {
  const t = m.final;
  if (t?.estado !== 'listo' || t.id !== d.id) throw new ErrorSitio('Ese video ya no está. Vuelve a exportarlo.');
  if (t.prueba) throw new ErrorSitio('Esa es solo una vista previa. Exporta el video para enviarlo.');
  if (!['grupo', 'privado'].includes(d.a) || (d.a === 'grupo' && !yo.grupo)) throw new ErrorSitio('Elige a dónde va.');
  const archivado = t.tipo === 'video' && (d.como === 'archivo' || (d.como !== 'video' && t.bytes > COMO_VIDEO)), clave = archivado ? `${d.a}-archivo` : d.a;
  if (t.enviado[clave]) throw new ErrorSitio('Ya lo enviaste ahí.');
  if (t.bytes > MAX_ENVIO) throw new ErrorSitio('Pesa demasiado para WhatsApp. Descárgalo o expórtalo con menos calidad.');
  if (t.tipo === 'video' && !archivado && t.bytes > COMO_VIDEO) throw new ErrorSitio(`WhatsApp no deja enviar videos de más de ${COMO_VIDEO / 1048576} MB. Envíalo como archivo.`);
  const sock = (yo.subbot ? sockSubbot : sockPrincipal)();
  if (!sock) throw new ErrorSitio('El bot se está reconectando a WhatsApp. Prueba en un momento.');
  t.enviado[clave] = 'enviando'; // antes de esperar nada, para que dos toques no lo manden dos veces
  try {
    const autor = d.a === 'grupo' ? await puedeEnviar(sock, yo) : null;
    const pie = String(d.pie ?? '').replace(/[\x00-\x09\x0b-\x1f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 600);
    const firma = autor ? `🎬 Video de @${U.userNum(autor)}` : '🎬 Tu video';
    const caption = [pie, firma].filter(Boolean).join('\n\n'), archivo = { url: t.ruta }, nombre = `video-${t.id.slice(0, 6)}`, mentions = autor ? [autor] : [];
    const contenido = t.tipo === 'audio' ? { audio: archivo, mimetype: 'audio/mpeg' }
      : !archivado ? { video: archivo, mimetype: 'video/mp4', caption, mentions }
        : { document: archivo, mimetype: 'video/mp4', fileName: `${nombre}.mp4`, caption, mentions };
    await sock.sendMessage(autor ? yo.grupo.id : yo.jid, contenido);
    t.enviado[clave] = 'listo';
  } catch (e) {
    delete t.enviado[clave];
    if (e instanceof ErrorSitio) throw e;
    console.error('[VIDEOEDITOR] enviar', e.message);
    // Sin conexión no es culpa del formato: no se avisa de nada raro
    if ([408, 428, 440, 503, 515].includes(e.output?.statusCode)) throw new ErrorSitio('El bot perdió la conexión con WhatsApp. Prueba otra vez en un momento.');
    if (t.tipo === 'video' && !archivado) { t.sinVideo = true; throw new ErrorSitio('WhatsApp no aceptó enviarlo como video. Pruébalo como archivo.'); }
    throw new ErrorSitio('WhatsApp no aceptó el envío. Prueba otra vez o descárgalo.');
  }
  return { ok: true };
}

const GUIA_IA = `Eres el asistente de un editor de video. Conviertes lo que pide la persona en órdenes para el editor.
Responde SOLO con un arreglo JSON de órdenes, sin explicaciones. Los tiempos van en segundos de la línea de tiempo. Órdenes:
{"o":"clip","n":1,"poner":{...}} cambia el clip número n ("todos" para todos). {"o":"tramo","desde":2,"hasta":5,"poner":{...}} cambia solo ese tramo.
{"o":"cortar","desde":2,"hasta":5} borra ese tramo. {"o":"dejar","desde":2,"hasta":5} deja solo ese tramo. {"o":"dividir","t":3}. {"o":"borrar","n":2}. {"o":"mover","n":3,"a":1}.
{"o":"transicion","n":2,"t":"fade","d":0.5} transición de entrada del clip n (o "todos"; "t":"" la quita). {"o":"texto","txt":"Hola","desde":0,"hasta":3,"y":0.3,"color":"#ffffff","tam":0.1,"ent":"sube"} ("y" va de -0.45 arriba a 0.45 abajo). {"o":"formato","v":"9:16"} (original, 9:16, 4:5, 3:4, 1:1, 4:3, 16:9). {"o":"fondo","v":"borroso"} o un color "#rrggbb".
"poner" admite: vel (0.1 a 10), vol (0 a 3), mudo (true/false), filtro (bn, sepia, vintage, calido, frio, cine, rosa, vivo, suave, drama, noche, invertido o ""), brillo, contraste, sat, temp (cada uno de -1 a 1), borroso, nitidez, vineta, grano, pixel, glitch (de 0 a 1), ang (grados), z (zoom, 1 es normal), eh (espejo), voz (ardilla, grave, robot, eco, cueva, telefono, agua, karaoke, saturado o ""), mov (acerca, aleja, izq, der, temblor, latido o ""), enc ("llenar" o "caber").
transiciones: fade, dissolve, fadeblack, fadewhite, slideleft, slideright, slideup, slidedown, wipeleft, wiperight, wipeup, wipedown, circleopen, circleclose, radial, zoomin, pixelize. ent: fundido, sube, baja, izq, der, zoom, gira.
Si no se puede hacer con estas órdenes, responde [].`;
function cuota(yo, que, nombre) {
  const hora = Math.floor(Date.now() / 3600000), c = (yo.cuotas ||= {});
  if (c[que]?.hora !== hora) c[que] = { hora, n: 0 };
  if (++c[que].n > POR_HORA[que]) throw new ErrorSitio(`Ya usaste mucho ${nombre} en esta hora. Prueba más tarde.`);
}
/* ---- Voces del P-Club ---- */
const MAX_VOZ = 500, EMOCIONES = ['normal', 'feliz', 'triste', 'sorprendida', 'asustada', 'enojada'];
const vocesDe = yo => (Fish.hayClave() ? [...VozFish.COMANDOS.values()].filter(c => c.voz && !U.blockedCmds[yo.grupo?.id]?.includes(c.name)).map(c => ({ v: c.name, n: c.nombre })) : []);
async function decir(yo, m, d) {
  const c = VozFish.COMANDOS.get(d.voz), texto = String(d.texto ?? '').replace(/[\x00-\x1f\[\]]/g, ' ').trim();
  if (!c || !vocesDe(yo).some(x => x.v === d.voz)) throw new ErrorSitio('Esa voz no está disponible.');
  if (!/[\p{L}\p{N}]/u.test(texto)) throw new ErrorSitio('Escribe qué quieres que diga.');
  if (texto.length > MAX_VOZ) throw new ErrorSitio(`Puede decir hasta ${MAX_VOZ} letras cada vez.`);
  const limite = yo.grupo && require('./pclub').pasaDelLimite(c.name, texto, { groupJid: yo.grupo.id, senderJid: yo.ids[0], senderPn: yo.jid, subbot: yo.subbot });
  if (limite) throw new ErrorSitio(`En ese grupo las voces dicen hasta ${limite} palabras cada vez.`);
  V.hayLugar(m, 2e6);
  if (!U.isBotOwner(...yo.ids)) cuota(yo, 'voz', 'las voces');
  try {
    const lectura = EMOCIONES.includes(d.emocion) ? { emocion: d.emocion, texto } : c.name === 'loquendo' ? { emocion: 'normal', texto } : await interpretar(texto);
    const f = path.join(m.carpeta, `subida-${V.id()}`);
    fs.writeFileSync(f, await VozFish.vozFish(lectura, c.voz, c.filtro));
    return V.agregar(m, f, `${c.nombre}: ${texto}`);
  } catch (e) {
    console.error('[VIDEOEDITOR] voz', e.message);
    throw new ErrorSitio(/saldo/.test(e.message) ? 'La cuenta de voces del bot no tiene saldo. Avisa a la dueña.' : `No se pudo crear la voz de ${c.nombre}. Prueba otra vez.`);
  }
}

/* ---- Subtítulos: transcribir gasta saldo, así que hay un tope al día entre todos ---- */
const USO_SUBS = 'videoSubs.json', SUBS_AL_DIA = 2 * 60 * 60;
function permisoSubs(yo, segundos) {
  if (U.isBotOwner(...yo.ids)) return;
  const dia = new Date().toISOString().slice(0, 10), g = U.loadJSON(USO_SUBS, {}), va = g.dia === dia ? Number(g.segundos) || 0 : 0;
  if (va + segundos > SUBS_AL_DIA) throw new ErrorSitio('Hoy ya se crearon muchos subtítulos. Mañana habrá más, o escríbelos tú.');
  cuota(yo, 'subs', 'los subtítulos automáticos');
  U.saveJSON(USO_SUBS, { dia, segundos: Math.ceil(va + segundos) });
}

async function pedirIA(yo, d, ia = module.exports.ia) {
  cuota(yo, 'ia', 'la IA');
  const texto = String(d.texto ?? '').trim().slice(0, 500);
  if (!texto) throw new ErrorSitio('Escribe qué quieres hacer.');
  const r = await ia(GUIA_IA, `Proyecto actual: ${String(d.resumen ?? '').slice(0, 4000)}\n\nPetición: ${texto}`).catch(e => { console.error('[VIDEOEDITOR] ia', e.message); throw new ErrorSitio('La IA no contestó. Prueba otra vez.'); });
  try {
    const l = JSON.parse(r.slice(r.indexOf('['), r.lastIndexOf(']') + 1));
    return { ordenes: l.filter(x => x && typeof x === 'object').slice(0, 40) };
  } catch { throw new ErrorSitio('La IA no entendió esa petición. Dila de otra forma.'); }
}

async function rutas({ req, res, pathname, searchParams, quien, sesion }) {
  const yo = personas.get(quien), metodo = req.method;
  if (!yo || !['GET', 'POST'].includes(metodo)) return;
  const minuto = Math.floor(Date.now() / 60000);
  if (yo.uso?.minuto !== minuto) yo.uso = { minuto, GET: 0, POST: 0 };
  if (++yo.uso[metodo] > POR_MINUTO[metodo]) throw new ErrorSitio('Vas muy rápido. Espera un minuto y sigue.');
  const m = V.mesa(quien), ruta = `${metodo} ${pathname}`;

  const medio = /^GET \/api\/(medio|tira|onda)\/([0-9a-f]{16})$/.exec(ruta);
  if (medio) {
    const x = Object.hasOwn(m.medios, medio[2]) && m.medios[medio[2]];
    const f = x && x.estado === 'listo' && (medio[1] === 'medio' ? x.vista : medio[1] === 'onda' ? x.onda : x.portada || x.tira && path.join(m.carpeta, `${medio[2]}t.jpg`));
    return f ? mandar(req, res, f) : undefined;
  }
  const mini = /^GET \/api\/mini\/([\w-]{11})$/.exec(ruta);
  if (mini) {
    const b = await V.miniatura(mini[1]);
    if (!b) return;
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=7200' });
    return res.end(b);
  }
  const stk = /^GET \/api\/sticker\/(ly|tg)\/(\w{1,64})\/(\d{1,3})$/.exec(ruta);
  if (stk) {
    const b = await Stickers.mini(stk[1], stk[2], Number(stk[3]));
    if (!b) return;
    res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=7200' });
    return res.end(b);
  }
  const oir = /^GET \/api\/oir\/([\w-]{11})$/.exec(ruta);
  if (oir) {
    const p = m.previas.get(oir[1]);
    return p?.ruta ? mandar(req, res, p.ruta) : undefined;
  }
  if (ruta === 'GET /api/final') {
    const t = m.final;
    if (t?.estado !== 'listo' || t.id !== searchParams.get('id')) return;
    return mandar(req, res, t.ruta, searchParams.has('bajar') && `video-${t.id.slice(0, 6)}${path.extname(t.ruta)}`);
  }
  if (ruta === 'GET /api/estado') return json(res, 200, { medios: V.fichas(m), final: V.verFinal(m), nuevos: m.nuevos?.splice(0) || [], ...(searchParams.has('todo') && { proyecto: m.proyecto, grupo: yo.grupo?.nombre || null, trozo: V.TROZO, maximo: V.MAX_ARCHIVO, comoVideo: COMO_VIDEO, maxEnvio: MAX_ENVIO, voces: vocesDe(yo), oye: Fish.hayClave() }) });
  if (ruta === 'POST /api/trozo') {
    const datos = await leerCuerpo(req, V.TROZO, 'Ese trozo es demasiado grande.');
    return json(res, 200, V.seguirSubida(m, searchParams.get('k'), Number(searchParams.get('desde')), datos));
  }
  if (ruta === 'POST /api/dibujo') {
    // Textos y dibujos hechos en la página, a su tamaño exacto
    const datos = await leerCuerpo(req, 25e6, 'Ese texto es demasiado grande. Hazlo más pequeño.');
    V.hayLugar(m, datos.length);
    const f = path.join(m.carpeta, `subida-${V.id()}`);
    fs.writeFileSync(f, datos);
    const i = V.agregar(m, f, searchParams.get('n') === 'Dibujo' ? 'Dibujo' : 'Texto', { exacta: true, oculto: true });
    await m.medios[i].lista;
    if (m.medios[i]?.estado !== 'listo' || m.medios[i].tipo !== 'imagen') { V.quitarMedio(m, i); throw new ErrorSitio('No se pudo preparar un texto. Prueba otra vez.'); }
    return json(res, 200, { id: i });
  }
  if (metodo !== 'POST') return;
  const d = await leerJson(req, 1e6);
  switch (pathname) {
    case '/api/proyecto': m.proyecto = d.proyecto && typeof d.proyecto === 'object' ? d.proyecto : null; return json(res, 200, { ok: true });
    case '/api/subir': return json(res, 200, { k: V.empezarSubida(m, d.nombre, d.bytes) });
    case '/api/quitar': for (const i of [].concat(d.id).slice(0, 100)) if (typeof i === 'string' && Object.hasOwn(m.medios, i)) V.quitarMedio(m, i); return json(res, 200, { ok: true });
    case '/api/congelar': return json(res, 200, { id: await V.congelar(m, String(d.id), d.t) });
    case '/api/derivar': return json(res, 200, { id: V.derivar(m, String(d.id), d.que === 'invertir' ? 'invertir' : 'estabilizar', d.ini, d.fin) });
    case '/api/exportar': return json(res, 200, { id: V.exportar(m, d.proyecto || {}, { corto: d.corto, tipo: d.tipo, prueba: d.prueba === true }) });
    case '/api/cancelar': V.cancelar(m); return json(res, 200, { ok: true });
    case '/api/enviar': return json(res, 200, await enviar(yo, m, d));
    case '/api/buscar': cuota(yo, 'buscar', 'la búsqueda'); return json(res, 200, { videos: await V.buscarYouTube(d.texto) });
    case '/api/stickers': cuota(yo, 'stickers', 'la búsqueda de stickers'); return json(res, 200, { packs: await Stickers.buscar(d.donde, d.texto) });
    case '/api/pack': {
      cuota(yo, 'packs', 'los packs de stickers');
      const p = await Stickers.abrir(d.donde, d.codigo);
      return json(res, 200, { nombre: p.nombre, stickers: p.stickers.map(s => s.animado) });
    }
    case '/api/sticker': cuota(yo, 'sticker', 'los stickers'); return json(res, 200, { id: await Stickers.poner(m, d.donde, d.codigo, d.n) });
    case '/api/voz': return json(res, 200, { id: await decir(yo, m, d) });
    case '/api/subs': return json(res, 200, { id: V.oir(m, d.proyecto || {}, ['videos', 'sonidos'].includes(d.que) ? d.que : 'todo', s => permisoSubs(yo, s)) });
    case '/api/subs-ver': return json(res, 200, V.verOido(m, d.id));
    case '/api/oir':
      if (!m.previas.has(String(d.id))) cuota(yo, 'oir', 'el botón de escuchar');
      await V.previa(m, String(d.id));
      return json(res, 200, { ok: true });
    case '/api/bajar': cuota(yo, 'bajar', 'las descargas de YouTube'); return json(res, 200, { id: V.bajarYouTube(m, String(d.id), d.nombre, d.tipo) });
    case '/api/ia': return json(res, 200, await pedirIA(yo, d));
    case '/api/salir': sitio.quitar(sesion); V.cerrar(quien); return json(res, 200, { ok: true });
  }
}
const atender = ctx => rutas(ctx).catch(e => { throw e instanceof V.ErrorVideo ? new ErrorSitio(e.message) : e; });

const sitio = crearSitio({
  etiqueta: 'VIDEOEDITOR',
  subdominio: 'video',
  cookie: '__Host-video',
  pagina: 'video.html',
  maxSesiones: 12,
  duracionMs: 6 * 60 * 60 * 1000,
  fuentesGoogle: true,
  vale: quien => personas.has(quien),
  atender,
});

// Prepara el enlace y, si venía un archivo, lo deja en la mesa de esa persona
async function enlace(yo) {
  const quien = [...personas].find(([, p]) => p.ids.some(j => yo.ids.includes(j)))?.[0] || yo.ids.find(j => j.endsWith('@lid')) || yo.ids[0];
  personas.set(quien, { ...personas.get(quien), ...yo });
  V.mesa(quien);
  return { quien, url: await sitio.enlace(quien) };
}
async function traer(quien, bajar, nombre) {
  const m = V.mesa(quien), f = path.join(m.carpeta, `subida-${V.id()}`);
  // La página puede abrirse antes de que llegue: se apunta como pendiente
  const aviso = V.id();
  m.medios[aviso] = { nombre, estado: 'preparando', avance: 0, bytes: 0, ruta: f };
  try {
    await bajar(f);
    V.hayLugar(m, fs.statSync(f).size);
    delete m.medios[aviso];
    (m.nuevos ||= []).push(V.agregar(m, f, nombre));
  } catch (e) {
    fs.rmSync(f, { force: true });
    if (m.medios[aviso]) Object.assign(m.medios[aviso], { estado: 'error', error: e instanceof V.ErrorVideo ? e.message : 'WhatsApp no dejó descargarlo. Reenvíalo y pide otro enlace' });
    if (!(e instanceof V.ErrorVideo)) console.error('[VIDEOEDITOR] descarga', e.message);
  }
}

module.exports = {
  preparar(principal, subbot) { sockPrincipal = principal; sockSubbot = subbot; },
  identificar: (jids, ...socks) => Perfiles.identidades(jids, sockPrincipal(), ...socks),
  enlace, traer, puedeEnviar, mandar, ia: deepseekPrompt, echar: sitio.echar, cerrar: sitio.cerrar, abierto: sitio.abierto, rapido: sitio.rapido,
};
