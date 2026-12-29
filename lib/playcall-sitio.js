const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { crearSitio, ErrorSitio, json, leerJson } = require('./sitio');
const V = require('./videoweb');
const { mandar } = require('./videoweb-sitio');
const Fish = require('./fishaudio');
const VozFish = require('./voz-fish');
const { interpretar } = require('./teto-emocion');
const Perfiles = require('./scustom-perfiles');
const Nombres = require('./nombres');
const Llamadas = require('./llamadas');
const P = require('./playcall');
const Pinterest = require('./pinterest');
const PClub = require('./pclub');
const ff = require('./ffmpeg');
const Disfraz = require('./disfraz');
const { esInapropiado } = require('./stellarwa');
const U = require('./utils');
const Acceso = require('./acceso');

// Página de !playcallweb: elegir a quién llamar, ponerle canciones y voces, y oír lo que dice. Solo owners y VIP.
// La llamada no se graba: el sonido pasa directo a la página de quien llama.
const MAX_MS = 30 * 60_000;
const SIN_PAGINA_MS = 30_000; // si se cierra la página, la llamada no se queda sola
const MAX_CANCIONES = 10, MAX_COLA = 20, MAX_VOZ = 500, MAX_GENTE = 40, MAX_NOMBRE = 25, MAX_FOTOS = 36;
const GRUPOS_MS = 60_000;
const EMOCIONES = ['normal', 'feliz', 'triste', 'sorprendida', 'asustada', 'enojada'];

let getSock = () => null, getSubbot = () => null;
const personas = new Map(); // clave -> { ids, nombre, vivos, cola, llamada, sonando, hablando, pausa, ultimo }
const id = () => randomBytes(6).toString('hex');
const limpio = (t, max) => String(t ?? '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Con el subbot solo llama la dueña principal: ni owners ni VIP
const puedeSubbot = yo => U.esPrincipalVerdadera(...yo.ids);
const cuentaDe = con => (con === 'subbot' ? getSubbot : getSock);
const conexion = (yo, con) => {
  if (con === 'subbot' && !puedeSubbot(yo)) throw new ErrorSitio('Solo la dueña principal puede llamar con el subbot.');
  const sock = cuentaDe(con)();
  if (con === 'subbot' && !sock?.user) throw new ErrorSitio('El subbot no está conectado.');
  if (!sock) throw new ErrorSitio('El bot se está reconectando a WhatsApp. Prueba en un momento.');
  return sock;
};

/* ---- A quién ---- */
const listas = new WeakMap(); // cuenta -> sus grupos
function todos(sock) {
  const l = listas.get(sock);
  if (l?.hasta > Date.now()) return l.datos;
  const datos = Promise.resolve(sock.groupFetchAllParticipating()).then(Object.values);
  listas.set(sock, { hasta: Date.now() + GRUPOS_MS, datos });
  datos.catch(() => { if (listas.get(sock)?.datos === datos) listas.delete(sock); });
  return datos;
}
const jids = p => [p.id, p.lid, p.phoneNumber].filter(Boolean).map(j => j.replace(/:\d+(?=@)/, ''));
const esUno = (p, ids) => jids(p).some(j => ids.includes(j));
// Solo los grupos donde también está quien usa la página: no se le enseña gente de otros
async function gruposDe(sock, yo) {
  const metas = await todos(sock).catch(() => { throw new ErrorSitio('WhatsApp no contestó. Prueba otra vez en un momento.'); });
  return metas.filter(g => !g.isCommunity && !g.isCommunityAnnounce && g.participants.some(p => esUno(p, yo.ids)))
    .sort((a, b) => String(a.subject).localeCompare(String(b.subject), 'es'));
}
const verGrupos = async (yo, con) => (await gruposDe(conexion(yo, con), yo)).map(g => ({ id: g.id, n: g.subject || 'Grupo sin nombre', c: g.participants.length }));
const numeroDe = p => jids(p).find(j => j.endsWith('@s.whatsapp.net'))?.split('@')[0] || '';
const nombreDe = p => Nombres.conocido(...jids(p)) || (numeroDe(p) ? `+${numeroDe(p)}` : `Integrante ${U.userNum(p.id).slice(-4)}`);
const plano = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function gente(yo, sock, grupo, texto) {
  const bot = [sock.user?.id, sock.user?.lid].filter(Boolean).map(j => j.replace(/:\d+(?=@)/, ''));
  const grupos = await gruposDe(sock, yo), q = plano(texto), cifras = q.replace(/\D/g, '');
  const vistos = new Set(), r = [];
  for (const g of grupo ? grupos.filter(x => x.id === grupo) : grupos) {
    for (const p of g.participants) {
      if (vistos.has(p.id) || esUno(p, bot)) continue;
      const nombre = nombreDe(p), numero = numeroDe(p);
      if (q && !plano(nombre).includes(q) && !(cifras.length > 3 && numero.includes(cifras))) continue;
      vistos.add(p.id);
      r.push({ id: p.id, g: g.id, grupo: g.subject || 'Grupo sin nombre', n: nombre, fin: numero.slice(-4), yo: esUno(p, yo.ids) });
    }
  }
  // Primero quienes tienen nombre
  const orden = x => (/^(\+|Integrante )/.test(x.n) ? 1 : 0);
  r.sort((a, b) => orden(a) - orden(b) || a.n.localeCompare(b.n, 'es'));
  return { gente: r.slice(0, MAX_GENTE), total: r.length };
}

/* ---- Canciones: se guardan las últimas, así oírla antes y ponerla después es una sola descarga ---- */
let carpeta = null;
const canciones = new Map(); // id de YouTube -> { lista: Promise<ruta>, ruta }
const turnos = []; // de dos en dos, para no ahogar el servidor
let bajando = 0;
const conTurno = async fn => {
  if (bajando >= 2) await new Promise(r => turnos.push(r)); else bajando++;
  try { return await fn(); } finally { if (turnos.length) turnos.shift()(); else bajando--; }
};
const nuevaCarpeta = () => fs.mkdtempSync(path.join(carpeta ||= fs.mkdtempSync(path.join(U.TMP_DIR, 'playcallweb-')), 'x-'));
const borrar = ruta => fs.rmSync(ruta, { recursive: true, force: true });
const enUso = ruta => [...personas.values()].some(y => y.sonando?.ruta === ruta || y.cola.some(x => x.ruta === ruta || x.original === ruta) || y.sonando?.original === ruta);

function cancion(video) {
  if (!/^[\w-]{11}$/.test(video)) throw new ErrorSitio('Esa canción no es válida.');
  const c = canciones.get(video) || { ruta: '' };
  canciones.delete(video);
  canciones.set(video, c); // la más reciente, al final
  c.lista ||= conTurno(async () => {
    const dir = nuevaCarpeta();
    try { return c.ruta = (await P.descargar(`https://www.youtube.com/watch?v=${video}`, '', dir)).audio; }
    catch (e) {
      console.error('[PLAYCALLWEB] canción', e.message);
      borrar(dir);
      canciones.delete(video);
      throw new ErrorSitio('No se pudo descargar esa canción. Prueba con otra.');
    }
  });
  for (const [k, x] of canciones) if (canciones.size > MAX_CANCIONES && k !== video && x.ruta && !enUso(x.ruta)) { canciones.delete(k); borrar(path.dirname(x.ruta)); }
  return c.lista;
}

/* ---- Disfraz: nombre y foto del bot durante la llamada ---- */
async function buscarFotos(yo, texto) {
  const q = limpio(texto, 150);
  if (!q) throw new ErrorSitio('Escribe qué foto buscas.');
  if (esInapropiado(q)) throw new ErrorSitio('Esa búsqueda no está permitida.');
  const r = await Pinterest.buscar(q).catch(e => { console.error('[PLAYCALLWEB] pinterest', e.message); throw new ErrorSitio('Pinterest no contestó. Prueba otra vez.'); });
  const claves = r.map(x => { const k = id(); yo.fotos.set(k, { resultado: x }); return k; });
  for (const k of yo.fotos.keys()) if (yo.fotos.size > MAX_FOTOS && !claves.includes(k)) yo.fotos.delete(k);
  return claves;
}
const verFoto = (yo, k) => { const f = yo.fotos.get(String(k)); return f ? (f.lista ||= conTurno(() => Pinterest.cuadrada(f.resultado)).catch(() => null)) : null; };
const ponerDisfraz = async (sock, l) => {
  const fallos = await Disfraz.poner(sock, l.disfraz);
  if (fallos.length) l.aviso = `No se pudo cambiar ${fallos.map(f => (f === 'foto' ? 'la foto' : 'el nombre')).join(' ni ')} del bot`;
};

/* ---- Lo que ve la página ---- */
function verEstado(yo) {
  const l = yo.llamada;
  return {
    llamada: l && { estado: l.estado, n: l.nombre, grupo: l.grupo, con: l.con, aviso: l.aviso, seg: l.desde ? Math.round((Date.now() - l.desde) / 1000) : 0 },
    cola: yo.cola.map(({ k, tipo, t, estado, aviso, version, original }) => ({ k, tipo, t, estado, aviso, version, cortada: !!original })), auto: yo.auto,
    sonando: yo.sonando?.t || '', hablando: yo.hablando[0]?.t || '', pausa: yo.pausa, ultimo: yo.ultimo,
  };
}
const emitir = yo => { const t = JSON.stringify(verEstado(yo)); for (const ws of yo.vivos.keys()) if (ws.readyState === 1) ws.send(t); };

function encolar(yo, x, lista) {
  if (yo.cola.length >= MAX_COLA) throw new ErrorSitio('La lista está llena. Quita algo primero.');
  Object.assign(x, { k: id(), estado: 'bajando', version: 0 });
  yo.cola.push(x);
  x.lista = lista.then(ruta => { Object.assign(x, { ruta, estado: 'lista' }); if (!yo.cola.includes(x)) tirar(x); }, () => { x.estado = 'error'; }).then(() => { avanzar(yo); emitir(yo); });
}
// Borra lo que solo usaba esta pieza. Las canciones descargadas se quedan: sirven para la próxima vez.
function tirar(x) {
  const usados = new Set([x?.ruta, x?.original].filter(Boolean));
  for (const c of canciones.values()) usados.delete(c.ruta);
  for (const ruta of usados) borrar(path.dirname(ruta));
}
// Pone lo siguiente de la lista si no suena nada. Con «auto» apagado solo suena lo que se elija.
function avanzar(yo) {
  const l = yo.llamada;
  if (l?.estado !== 'activa' || yo.sonando) return;
  const i = yo.elegida ? yo.cola.findIndex(x => x.k === yo.elegida) : yo.auto ? yo.cola.findIndex(x => x.estado !== 'error') : -1;
  yo.elegida = '';
  if (i < 0 || yo.cola[i].estado !== 'lista') return;
  [yo.sonando] = yo.cola.splice(i, 1);
  yo.pausa = false;
  l.control.musica(yo.sonando.ruta);
}

function sonarYa(yo, k) {
  if (yo.llamada?.estado !== 'activa') throw new ErrorSitio('Aún no hay nadie en la llamada.');
  if (yo.cola.find(x => x.k === k)?.estado !== 'lista') throw new ErrorSitio('Eso todavía no está listo.');
  yo.elegida = k;
  if (yo.sonando) yo.llamada.control.saltar(); // al parar, entra la elegida
  else avanzar(yo);
}

/* ---- Oír y recortar lo que espera en la lista ---- */
const RATE_ONDA = 4000, PICOS = 240, MIN_CORTE = 0.2;
const correr = (args, alLeer) => new Promise((ok, mal) => {
  const p = spawn(ff.FFMPEG, ['-v', 'error', '-nostdin', ...args], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 90_000 });
  let err = '';
  p.stdout.on('data', d => alLeer?.(d));
  p.stderr.on('data', d => { err += d; });
  p.on('error', mal);
  p.on('close', c => (c === 0 ? ok() : mal(new Error(err.trim().slice(0, 200) || 'ffmpeg falló'))));
});
const pieza = (yo, k) => {
  const x = yo.cola.find(y => y.k === k);
  if (x?.estado !== 'lista') throw new ErrorSitio('Eso ya no está en la lista.');
  return x;
};
// Duración y dibujo del sonido, para elegir por dónde cortar
function onda(x) {
  if (x.onda?.ruta === x.ruta) return x.onda.lista;
  const lista = (async () => {
    const trozos = [];
    await conTurno(() => correr(['-i', x.ruta, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE_ONDA), '-f', 's16le', 'pipe:1'], d => trozos.push(d)));
    const pcm = Buffer.concat(trozos), n = pcm.length >> 1, paso = Math.max(1, Math.ceil(n / PICOS)), picos = [];
    for (let i = 0; i < n; i += paso) {
      let max = 0;
      for (let j = i; j < Math.min(n, i + paso); j++) max = Math.max(max, Math.abs(pcm.readInt16LE(j * 2)));
      picos.push(max);
    }
    const alto = Math.max(1, ...picos);
    return { dur: n / RATE_ONDA, picos: picos.map(p => Math.round(p / alto * 100)) };
  })();
  x.onda = { ruta: x.ruta, lista };
  lista.catch(() => { x.onda = null; });
  return lista;
}
const verOnda = async (yo, k) => {
  const x = pieza(yo, k);
  return { ...await onda(x).catch(e => { console.error('[PLAYCALLWEB] onda', e.message); throw new ErrorSitio('No se pudo leer ese audio.'); }), version: x.version };
};

// quitar: borra el trozo marcado; si no, deja solo ese trozo
async function cortar(yo, { k, ini, fin, quitar, version }) {
  const x = pieza(yo, k), { dur } = await verOnda(yo, k);
  if (x.estado !== 'lista' || x.version !== version) throw new ErrorSitio('Ese audio cambió. Vuelve a abrirlo.');
  const a = Math.max(0, Number(ini)), b = Math.min(dur, Number(fin)), trozo = b - a;
  if (!(trozo >= MIN_CORTE)) throw new ErrorSitio('Marca un trozo más largo.');
  if (quitar ? dur - trozo < MIN_CORTE : trozo > dur - 0.05) throw new ErrorSitio(quitar ? 'Así no quedaría nada.' : 'Está marcado entero: mueve el principio o el final.');
  const de = x.ruta, dir = nuevaCarpeta(), ruta = path.join(dir, 'corte.ogg');
  // Trozos que se quedan, uno detrás de otro
  const quedan = (quitar ? [[0, a], [b, dur]] : [[a, b]]).filter(([i, f]) => f - i > 0.02);
  const filtro = `[0:a:0]aresample=48000,asplit=${quedan.length}${quedan.map((_, i) => `[e${i}]`).join('')};`
    + quedan.map(([i, f], n) => `[e${n}]atrim=start=${i.toFixed(3)}:end=${f.toFixed(3)},asetpts=PTS-STARTPTS[s${n}];`).join('')
    + `${quedan.map((_, i) => `[s${i}]`).join('')}concat=n=${quedan.length}:v=0:a=1[fin]`;
  Object.assign(x, { estado: 'cortando', aviso: '' });
  // No se espera aquí: una canción larga tarda unos segundos y la página ve el cambio en la lista
  x.lista = conTurno(() => correr(['-i', de, '-filter_complex', filtro, '-map', '[fin]', '-c:a', 'libopus', '-b:a', '96k', ruta])).then(() => {
    x.ruta = ruta;
    if (x.original) borrar(path.dirname(de)); else x.original = de;
    x.version++;
  }, err => {
    console.error('[PLAYCALLWEB] corte', err.message);
    borrar(dir);
    x.aviso = 'No se pudo cortar';
  }).then(() => {
    x.estado = 'lista';
    if (!yo.cola.includes(x)) tirar(x);
    avanzar(yo);
    emitir(yo);
  });
}
function deshacerCortes(yo, k) {
  const x = pieza(yo, k);
  if (!x.original) return;
  borrar(path.dirname(x.ruta));
  Object.assign(x, { ruta: x.original, original: '', version: x.version + 1, aviso: '' });
}

/* ---- Llamar ---- */
const NO = {
  bot: () => 'El bot no puede llamarse a sí mismo.',
  off: () => 'Esa persona no quiere recibir llamadas del bot.',
  espera: min => `Ya se le llamó hace poco. Espera ${min} min.`,
};
const FINALES = {
  colgo: (n, s) => `${n} colgó a los ${s} s.`,
  limite: () => 'La llamada llegó al máximo de 30 minutos.',
  rechazada: n => `${n} rechazó la llamada.`,
  'sin-respuesta': n => `${n} no contestó.`,
  cancelada: () => 'Llamada terminada.',
  fallo: () => 'La llamada falló. Las llamadas del bot son experimentales: prueba otra vez.',
};

async function llamar(yo, d) {
  const con = d.con === 'subbot' ? 'subbot' : 'bot', sock = conexion(yo, con);
  if (!yo.vivos.size) throw new ErrorSitio('La página perdió la conexión en vivo. Espera un momento y prueba otra vez.');
  const reserva = P.ocupar();
  if (!reserva) throw new ErrorSitio('El bot ya está en otra llamada. Espera a que termine.');
  try {
    const g = (await gruposDe(sock, yo)).find(x => x.id === d.grupo), p = g?.participants.find(x => x.id === d.persona);
    if (!p) throw new ErrorSitio('Esa persona ya no está en el grupo.');
    const no = await P.revisar(reserva, sock, ...jids(p));
    if (no) throw new ErrorSitio(NO[no.no](no.minutos));
    const disfraz = { nombre: limpio(d.nombre, MAX_NOMBRE), foto: d.foto ? await verFoto(yo, d.foto) : null };
    if (d.foto && !disfraz.foto) throw new ErrorSitio('Esa foto ya no está. Elige otra.');
    Object.assign(yo, { llamada: { estado: 'preparando', nombre: nombreDe(p), grupo: g.subject || '', con, reserva, disfraz }, ultimo: '', sonando: null, elegida: '', hablando: [], pausa: false });
    conducir(yo, sock, g.id, p.id, reserva).catch(e => console.error('[PLAYCALLWEB]', e.message));
  } catch (e) { P.soltar(reserva); throw e; }
}

const devolverPerfil = con => { Disfraz.devolver(cuentaDe(con), () => [...personas.values()].some(y => y.llamada?.con === con)).catch(e => console.error('[DISFRAZ]', e.message)); };

async function conducir(yo, sock, grupo, jid, reserva) {
  const l = yo.llamada, señal = reserva.control.signal;
  let r = { motivo: 'cancelada', segundos: 0 };
  emitir(yo);
  try {
    // Con lo primero de la lista ya descargado, empieza a sonar en cuanto contesta
    if (yo.auto && yo.cola.length) await Promise.race([yo.cola[0].lista, new Promise(ok => señal.addEventListener('abort', ok, { once: true }))]);
    if (señal.aborted) return;
    if (Object.keys(Disfraz.pendiente(sock)).length) await Disfraz.quitar(sock); // el de la llamada anterior
    if (l.disfraz.nombre || l.disfraz.foto) await ponerDisfraz(sock, l);
    if (señal.aborted) return;
    P.anotar(reserva);
    l.estado = 'llamando';
    emitir(yo);
    let uso = 0;
    const control = await Llamadas.marcar({
      sock, jid, señal,
      alContestar: c => { Object.assign(l, { control: c, estado: 'activa', desde: Date.now() }); avanzar(yo); emitir(yo); },
      alOir: pcm => {
        // Con mala conexión, mejor un corte que ir con retraso
        for (const ws of yo.vivos.keys()) if (ws.readyState === 1 && ws.bufferedAmount < 100_000) ws.send(pcm);
        if (Date.now() - uso < 30_000) return;
        uso = Date.now();
        for (const usar of yo.vivos.values()) usar(); // hablar cuenta como usar la página
      },
      alAcabar: tipo => {
        if (tipo === 'voz') yo.hablando.shift();
        else { tirar(yo.sonando); yo.sonando = null; avanzar(yo); }
        emitir(yo);
      },
    }, { maxMs: MAX_MS });
    r = await control.fin;
  } catch (e) {
    console.error('[PLAYCALLWEB] llamada', e.message);
    r = { motivo: 'fallo' };
  } finally {
    if (r.motivo === 'fallo') P.olvidar(reserva);
    P.soltar(reserva);
    tirar(yo.sonando);
    Object.assign(yo, { llamada: null, sonando: null, hablando: [], pausa: false, ultimo: FINALES[r.motivo](l.nombre, r.segundos) });
    devolverPerfil(l.con);
    emitir(yo);
  }
}

/* ---- Voces ---- */
const voces = () => (Fish.hayClave() ? [...VozFish.COMANDOS.values()].filter(c => c.voz).map(c => ({ v: c.name, n: c.nombre })) : []);
async function decir(yo, d) {
  const c = VozFish.COMANDOS.get(d.voz), texto = limpio(String(d.texto ?? '').replace(/[[\]]/g, ' '), MAX_VOZ + 1);
  if (!c?.voz || !Fish.hayClave()) throw new ErrorSitio('Esa voz no está disponible.');
  if (!/[\p{L}\p{N}]/u.test(texto)) throw new ErrorSitio('Escribe qué quieres que diga.');
  if (texto.length > MAX_VOZ) throw new ErrorSitio(`Puede decir hasta ${MAX_VOZ} letras cada vez.`);
  if (yo.cola.length >= MAX_COLA) throw new ErrorSitio('La lista está llena. Quita algo primero.');
  let ruta;
  try {
    const lectura = EMOCIONES.includes(d.emocion) ? { emocion: d.emocion, texto } : c.name === 'loquendo' ? { emocion: 'normal', texto } : await interpretar(texto);
    const audio = await VozFish.vozFish(lectura, c.voz, c.filtro);
    ruta = path.join(nuevaCarpeta(), 'voz.ogg');
    fs.writeFileSync(ruta, audio);
  } catch (e) {
    console.error('[PLAYCALLWEB] voz', e.message);
    throw new ErrorSitio(/saldo/.test(e.message) ? 'La cuenta de voces del bot no tiene saldo.' : `No se pudo crear la voz de ${c.nombre}. Prueba otra vez.`);
  }
  const x = { tipo: 'voz', t: `${c.nombre}: ${texto}`, ruta };
  // En la llamada habla ya; antes, o si se eligió decidir cuándo suena cada cosa, espera en la lista
  if (yo.auto && yo.llamada?.estado === 'activa') { yo.hablando.push(x); yo.llamada.control.voz(ruta); emitir(yo); return { ya: true }; }
  encolar(yo, x, Promise.resolve(ruta));
  emitir(yo);
  return { ya: false };
}

/* ---- Escenas y guiones ---- */
// Una cosa a la vez por persona: gastan saldo y tardan
const deUnaEnUna = async (yo, fn) => {
  if (yo.ocupado) throw new ErrorSitio('Espera a que termine lo anterior.');
  yo.ocupado = true;
  try { return await fn(); } finally { yo.ocupado = false; }
};
const escena = (yo, d) => deUnaEnUna(yo, async () => {
  const idea = limpio(d.idea, 1000);
  if (esInapropiado(idea)) throw new ErrorSitio('Esa idea no está permitida.');
  const guion = await PClub.escribirEscena(idea).catch(e => { console.error('[PLAYCALLWEB] escena', e.message); return null; });
  if (!guion) throw new ErrorSitio('La IA no pudo escribir la escena. Prueba otra vez.');
  return { guion };
});
const guion = (yo, d) => deUnaEnUna(yo, async () => {
  if (!Fish.hayClave()) throw new ErrorSitio('Las voces no están configuradas en el bot.');
  const texto = String(d.guion ?? '').replace(/\r/g, '').trim();
  if (!texto) throw new ErrorSitio('Escribe el guion o pide una escena.');
  if (yo.cola.length >= MAX_COLA) throw new ErrorSitio('La lista está llena. Quita algo primero.');
  if (yo.cola.some(x => x.tipo === 'escena' && x.estado === 'bajando')) throw new ErrorSitio('Ya se está grabando un guion. Espera a que termine.');
  const g = await PClub.montarGuion(texto);
  if (g.error) throw new ErrorSitio(g.error);
  const reparto = [...new Set(g.replicas.map(r => r.personaje))].join(', ');
  const x = { tipo: 'escena', t: limpio(g.titulo || reparto, 120) };
  encolar(yo, x, PClub.grabar(g.replicas).then(({ audio, faltan }) => {
    if (!audio) throw new Error('sin voces');
    if (faltan) x.aviso = `Faltan ${faltan} de ${g.replicas.length} intervenciones: su voz falló`;
    const ruta = path.join(nuevaCarpeta(), 'escena.ogg');
    fs.writeFileSync(ruta, audio);
    return ruta;
  }));
  return { sinVoz: g.sinVoz };
});

/* ---- Rutas ---- */
async function rutas({ req, res, pathname, searchParams, quien, sesion }) {
  const yo = personas.get(quien), ruta = `${req.method} ${pathname}`;
  if (!yo) return;
  if (ruta === 'GET /api/inicio') {
    return json(res, 200, { grupos: await verGrupos(yo, 'bot'), subbot: puedeSubbot(yo) ? { conectado: !!getSubbot()?.user } : null, voces: voces(), emociones: EMOCIONES, ...verEstado(yo) });
  }
  if (ruta === 'GET /api/grupos') return json(res, 200, { grupos: await verGrupos(yo, searchParams.get('con')) });
  if (ruta === 'GET /api/gente') return json(res, 200, await gente(yo, conexion(yo, searchParams.get('con')), searchParams.get('grupo'), limpio(searchParams.get('q'), 60)));
  if (ruta === 'GET /api/previa') {
    const c = canciones.get(searchParams.get('id'));
    return c?.ruta ? mandar(req, res, c.ruta) : undefined;
  }
  if (ruta === 'GET /api/pieza') {
    const x = yo.cola.find(y => y.k === searchParams.get('k'));
    return x?.ruta && fs.existsSync(x.ruta) ? mandar(req, res, x.ruta) : undefined;
  }
  if (ruta === 'GET /api/onda') return json(res, 200, await verOnda(yo, searchParams.get('k')));
  if (ruta === 'GET /api/foto') {
    const foto = await verFoto(yo, searchParams.get('k'));
    if (!foto) return;
    res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    return res.end(foto);
  }
  if (req.method !== 'POST') return;
  const d = await leerJson(req, 20e3);
  switch (pathname) {
    case '/api/buscar': return json(res, 200, { videos: (await V.buscarYouTube(d.texto)).filter(x => x.dur <= P.MAX_SEGUNDOS) });
    case '/api/fotos': return json(res, 200, { fotos: await buscarFotos(yo, d.texto) });
    case '/api/oir': await cancion(String(d.id)); break;
    case '/api/poner': encolar(yo, { tipo: 'cancion', t: limpio(d.titulo, 120) || 'Canción' }, cancion(String(d.id))); break;
    case '/api/quitar': {
      const x = yo.cola.find(y => y.k === d.k);
      yo.cola = yo.cola.filter(y => y !== x);
      if (x?.estado === 'lista') tirar(x); // si aún se prepara, se tira al terminar
      avanzar(yo);
      break;
    }
    case '/api/cortar': await cortar(yo, d); break;
    case '/api/original': deshacerCortes(yo, d.k); break;
    case '/api/auto': yo.auto = d.si === true; avanzar(yo); break;
    case '/api/ahora': sonarYa(yo, d.k); break;
    case '/api/escena': return json(res, 200, await escena(yo, d));
    case '/api/guion': return void json(res, 200, await guion(yo, d).finally(() => emitir(yo)));
    case '/api/saltar': if (yo.sonando) yo.llamada?.control?.saltar(); break;
    case '/api/pausa': if (yo.sonando && yo.llamada?.control?.pausar(!yo.pausa)) yo.pausa = !yo.pausa; break;
    case '/api/voz': return json(res, 200, await decir(yo, d));
    case '/api/llamar': await llamar(yo, d); break;
    case '/api/colgar': yo.llamada?.reserva.control.abort(); break;
    default: return;
  }
  emitir(yo);
  json(res, 200, { ok: true });
}
const atender = ctx => rutas(ctx).catch(e => { throw e instanceof V.ErrorVideo ? new ErrorSitio(e.message) : e; });

function conectar(ws, { quien, usar }) {
  const yo = personas.get(quien);
  if (!yo) return ws.close(4001);
  clearTimeout(yo.solo);
  yo.vivos.set(ws, usar);
  ws.on('close', () => {
    yo.vivos.delete(ws);
    if (!yo.vivos.size) yo.solo = setTimeout(() => yo.llamada?.reserva.control.abort(), SIN_PAGINA_MS);
  });
  ws.send(JSON.stringify(verEstado(yo)));
}

const sitio = crearSitio({
  etiqueta: 'PLAYCALLWEB',
  subdominio: 'llamadas',
  cookie: '__Host-llamadas',
  pagina: 'llamada.html',
  maxSesiones: 12,
  duracionMs: 3 * 60 * 60 * 1000,
  vale: quien => personas.has(quien) && Acceso.valeEnPagina('playcallweb', personas.get(quien).ids), // si le quitan el permiso, se cierra
  atender,
  enVivo: conectar,
  alCerrar: () => {
    for (const yo of personas.values()) yo.llamada?.reserva.control.abort();
    personas.clear();
    canciones.clear();
    if (carpeta) borrar(carpeta);
    carpeta = null;
  },
});

async function enlace(ids, nombre) {
  const quien = [...personas].find(([, p]) => p.ids.some(j => ids.includes(j)))?.[0] || ids.find(j => j.endsWith('@lid')) || ids[0];
  const yo = personas.get(quien) || { vivos: new Map(), fotos: new Map(), cola: [], auto: true, elegida: '', llamada: null, sonando: null, hablando: [], pausa: false, ultimo: '' };
  Object.assign(yo, { ids, nombre: limpio(nombre, 40) });
  personas.set(quien, yo);
  const url = await sitio.enlace(quien);
  personas.set(quien, yo); // por si el sitio se cerró mientras se preparaba
  return url;
}

module.exports = {
  preparar(bot, subbot) { getSock = bot; getSubbot = subbot; },
  alConectar: devolverPerfil, // si el bot se apagó en mitad de una llamada
  identificar: (lista, sock) => Perfiles.identidades(lista, getSock(), sock),
  enlace, cerrar: sitio.cerrar, abierto: sitio.abierto, rapido: sitio.rapido,
};
