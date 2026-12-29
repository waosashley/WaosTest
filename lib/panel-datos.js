const fs = require('node:fs');
const path = require('node:path');
const U = require('./utils');
const Acceso = require('./acceso');
const Alertas = require('./alertas');
const Antilink = require('./antilink');
const Antispam = require('./antispam');
const AudioSticker = require('./audiosticker');
const AutoReply = require('./autoreply');
const Economy = require('./economy');
const Fish = require('./fishaudio');
const Gacha = require('./gacha');
const Greetings = require('./greetings');
const ImageBans = require('./imagebans');
const ImageHash = require('./imagehash');
const Mutes = require('./mutes');
const NoViewOnce = require('./noviewonce');
const Nombres = require('./nombres');
const Nsfw = require('./nsfwdetector');
const OnlyAdmin = require('./onlyadmin');
const OnlyViewOnce = require('./onlyviewonce');
const PClub = require('./pclub');
const Roles = require('./roles');
const Scheduler = require('./scheduler');
const StickerBans = require('./stickerbans');
const StickerHash = require('./stickerhash');
const StickerCustom = require('./stickercustom');
const Subbot = require('./subbot');
const SU = require('./subusuarios');
const WarnLimit = require('./warnlimit');
const MiembrosFB = require('../plugins/miembrosfb');

// Lee y cambia los ajustes del bot para el panel web, con las mismas funciones que usan los comandos.

const { ErrorSitio: ErrorPanel } = require('./sitio'); // su mensaje se muestra tal cual en la página

const INTERRUPTORES = {
  antilink: { leer: g => Antilink.estado(g).enabled, poner: (g, on) => Antilink.guardar(g, { enabled: on }) },
  antispam: { leer: g => Antispam.estado(g).enabled, poner: Antispam.guardar },
  nsfw: { leer: Nsfw.estaActivo, poner: Nsfw.setActivo },
  alertas: { leer: Alertas.estaActivo, poner: Alertas.setActivo },
  onlyadmin: { leer: OnlyAdmin.estaActivo, poner: OnlyAdmin.setActivo },
  onlyviewonce: { leer: OnlyViewOnce.estaActivo, poner: OnlyViewOnce.setActivo },
  noviewonce: { leer: NoViewOnce.estaActivo, poner: NoViewOnce.setActivo },
  economy: { leer: Economy.activa, poner: Economy.setActiva },
  gacha: { leer: Gacha.grupoActivo, poner: Gacha.setGrupoActivo },
  pclub: { leer: PClub.activo, poner: PClub.cambiarActivo },
  audio: { leer: PClub.conAudio, poner: PClub.cambiarAudio },
};
const SALUDOS = { hi: 'bienvenida', bye: 'despedida' };
const AVISOS = { '': [false, false], count: [true, false], tag: [false, true], 'count-tag': [true, true] };
const DURACIONES = { '': null, '1 hora': 3600e3, '24 horas': 864e5, '7 días': 7 * 864e5, '30 días': 30 * 864e5 };
const SIN_BLOQUEO = ['blockcmd', 'unblockcmd', 'blockcmdlist', 'panel'];
const ESPERA_GRUPOS_MS = 2 * 60 * 1000;

let grupos = { hasta: 0, lista: null };

async function gruposDelBot(sock) {
  if (grupos.lista && grupos.hasta > Date.now()) return grupos.lista;
  const todos = Object.values(await sock.groupFetchAllParticipating());
  grupos = { hasta: Date.now() + ESPERA_GRUPOS_MS, lista: todos };
  return todos;
}

// Comandos del menú por categorías: [[título, [[nombre, descripción]]]]. Cada comando sale una sola vez, con su nombre principal.
function comandos(plugins) {
  const vistos = new Set(SIN_BLOQUEO);
  return (plugins.get('menu')?.categorias || []).map(c => [c.title, c.items.flatMap(([uso, desc]) => uso.split(' / ')
    .map(x => x.trim()).filter(x => x.startsWith('!'))
    .map(x => plugins.get(x.slice(1).split(/\s/)[0].toLowerCase())?.name)
    .filter(n => n && !vistos.has(n) && vistos.add(n))
    .map(n => [n, (c.key === 'interacciones' ? 'Interacción con alguien del grupo' : desc)
      .replace(/\s*\([^()]*\)/g, '').split(/[;:]/)[0].slice(0, 90).trim()]))]).filter(c => c[1].length);
}

// Todos los comandos por secciones, para elegir quién puede usar cada uno
const permisos = plugins => Acceso.secciones(plugins, Object.keys(StickerCustom.leerRegistro()).filter(n => !plugins.has(n)));

function prepararPermisos(plugins, antes = {}, despues = {}) {
  return Object.keys(despues).filter(n => despues[n] !== antes[n]).map(n => {
    const plugin = plugins.get(n) || StickerCustom.buscar(n);
    if (plugin?.name !== n) throw new ErrorPanel(`El comando «${n.slice(0, 40)}» ya no existe.`);
    if (Acceso.esFijo(n) || !Acceso.NIVELES.includes(despues[n])) throw new ErrorPanel(`El permiso de «${n}» no se puede cambiar.`);
    return () => Acceso.poner(plugin, despues[n]);
  });
}

// Una entrada por persona, aunque estén guardados su número y su LID: { n: nombre, id: 'jid,jid' }
async function personas(sock, jids) {
  const juntas = new Map();
  for (const jid of jids) {
    const num = U.userNum(jid);
    const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(`${num}@lid`).catch(() => null);
    const numero = pn ? U.userNum(pn) : num;
    juntas.set(numero, [...(juntas.get(numero) || []), jid]);
  }
  return Promise.all([...juntas].map(async ([numero, ids]) => {
    const nombre = await Nombres.obtener(sock, `${numero}@s.whatsapp.net`) || await Nombres.obtener(sock, `${numero}@lid`);
    return { n: nombre ? `${nombre} (${numero})` : numero, id: ids.join(',') };
  }));
}

// Número escrito en el panel → todos sus identificadores (número y LID)
async function buscarPersona(sock, texto) {
  const numero = String(texto).replace(/\D/g, '');
  if (numero.length < 8 || numero.length > 15) throw new ErrorPanel(`«${String(texto).slice(0, 40)}» no es un número. Escríbelo con el prefijo del país.`);
  const [hallado] = await sock.onWhatsApp(numero) || [];
  if (!hallado?.exists) throw new ErrorPanel(`El número ${numero} no está en WhatsApp.`);
  const jids = await Roles.identificadores(sock, hallado.jid);
  if (hallado.lid) jids.push(hallado.lid);
  return [...new Set(jids.map(j => `${U.userNum(j)}@${String(j).split('@')[1]}`))];
}

// ---------- Baneados ----------
const esHash = h => /^[0-9a-f]{64}$/.test(h);
const archivo = (tipo, h) => ({
  s: path.join(U.STICKERS_DIR, `${h}.webp`), a: path.join(U.STICKERS_DIR, `${h}.ogg`), i: path.join(U.IMAGES_DIR, `${h}.jpg`),
})[tipo];

// Cada sticker o audio se banea con varios hashes (archivo, sonido, huella): aquí se juntan en un solo elemento
function listarBaneados() {
  const metaAudio = U.loadJSON('stickerAudio.json', {});
  const stickerDe = new Map(Object.entries(metaAudio).filter(([, m]) => m.audioSha).map(([h, m]) => [m.audioSha, h]));
  const todos = StickerBans.todosLosBaneados();
  const elementos = new Map();
  const propios = [...todos].filter(h => !h.startsWith('fp:'));
  const deSticker = new Set();
  for (const h of propios.filter(x => fs.existsSync(archivo('s', x)))) {
    const sonido = metaAudio[h]?.audioSha;
    // Si el sonido tiene su propia huella, se baneó aparte con !banaudio
    const suyo = sonido && todos.has(sonido) && !todos.has(`fp:${sonido}`) ? sonido : null;
    if (suyo) deSticker.add(suyo);
    elementos.set(h, { tipo: 'sticker', hashes: [h, `fp:${h}`, suyo].filter(x => x && todos.has(x)), ogg: h });
  }
  for (const h of propios) {
    if (elementos.has(h) || deSticker.has(h)) continue;
    elementos.set(h, { tipo: stickerDe.has(h) || todos.has(`fp:${h}`) ? 'audio' : 'sticker', hashes: [h, `fp:${h}`].filter(x => todos.has(x)), ogg: stickerDe.get(h) || h });
  }
  for (const h of todos) {
    const base = h.slice(3);
    if (h.startsWith('fp:') && !elementos.has(base)) elementos.set(base, { tipo: 'audio', hashes: [h], ogg: stickerDe.get(base) || base });
  }
  for (const h of ImageBans.todosLosBaneados()) elementos.set(h, { tipo: 'imagen', hashes: [h] });

  return [...elementos].map(([id, e]) => {
    const Lib = e.tipo === 'imagen' ? ImageBans : StickerBans;
    const a = Lib.alcance(e.hashes);
    const seg = e.ogg && fs.existsSync(archivo('a', e.ogg)) ? metaAudio[e.ogg]?.seconds || 1 : 0;
    const img = e.tipo === 'sticker' ? 's' : e.tipo === 'imagen' ? 'i' : null;
    return {
      id, t: e.tipo, n: `${e.tipo[0].toUpperCase()}${e.tipo.slice(1)} ${id.slice(0, 6)}`,
      all: a.global, com: a.comunidades, g: a.grupos, off: a.excepciones, warn: a.aviso, s: seg,
      img: img && fs.existsSync(archivo(img, id)) ? `media/${img}/${id}` : null,
      snd: seg ? `media/a/${e.ogg}` : null, hashes: e.hashes,
    };
  });
}

// Archivo de un elemento baneado, o null. Solo sirve los que están baneados.
function mediaBaneada(tipo, hash) {
  if (!esHash(hash) || !['s', 'a', 'i'].includes(tipo)) return null;
  const ruta = `media/${tipo}/${hash}`;
  return listarBaneados().some(b => b.img === ruta || b.snd === ruta) ? archivo(tipo, hash) : null;
}

// ---------- Leer ----------
async function leerGrupo(sock, meta) {
  const id = meta.id;
  const yo = [sock.user?.id, sock.user?.lid].map(U.userNum).filter(Boolean);
  const { limite, mod } = WarnLimit.obtener(id);
  const saludo = tipo => { const c = Greetings.obtener(id, tipo); return { on: !!c.on, text: c.texto }; };
  return {
    id, name: meta.subject || 'Grupo sin nombre', n: meta.participants.length, com: meta.linkedParent || null,
    admin: meta.participants.some(p => p.admin && [p.id, p.lid, p.phoneNumber].some(j => j && yo.includes(U.userNum(j)))),
    on: Object.fromEntries(Object.entries(INTERRUPTORES).map(([k, i]) => [k, !!i.leer(id)])),
    warns: { limit: limite || 0, mod: mod ? U.userNum(mod) : '', stickers: !U.stickerWarnsOff[id] },
    hi: saludo('bienvenida'), bye: saludo('despedida'),
    auto: AutoReply.listar(id).map(r => [r.palabra, r.respuesta]),
    words: [...(U.groupBannedWords[id] || [])],
    block: [...(U.blockedCmds[id] || [])].sort(),
    silent: [...Alertas.silenciadas(id)],
    links: await personas(sock, Antilink.estado(id).allowed || []),
    times: Scheduler.listFor(id).map(s => [s.action, s.time, s.countdown ? (s.tag ? 'count-tag' : 'count') : s.tag ? 'tag' : '', s.message || '', s.id])
      .sort((a, b) => (a[1] < b[1] ? -1 : 1)),
    muted: await personas(sock, Mutes.listar(id).map(m => m.jid)),
  };
}

async function leerRoles(sock) {
  const filas = [];
  const poner = async (rol, entradas) => {
    for (const p of await personas(sock, entradas.map(e => e.num))) {
      const ms = entradas.find(e => p.id.split(',').includes(e.num)).restanteMs;
      filas.push([p.n, rol, ms ? Mutes.formatoRestante(ms) : '', p.id]);
    }
  };
  await poner('principal', U.listarPrincipal().map(num => ({ num })));
  for (const rol of ['tester', 'owner', 'vip']) await poner(rol, U.listarRol(rol));
  await poner('subbot', SU.cargar().map(num => ({ num })));
  return filas;
}

// Comunidades de los grupos del bot, y las que tienen alertas aunque ya no haya grupos suyos
function listarComunidades(todos) {
  const nombres = new Map(todos.filter(g => g.isCommunity).map(g => [g.id, g.subject || 'Comunidad']));
  for (const g of todos) if (g.linkedParent && !nombres.has(g.linkedParent)) nombres.set(g.linkedParent, `Comunidad de ${g.subject || 'un grupo'}`);
  for (const id of Alertas.reparto().comunidades) if (!nombres.has(id)) nombres.set(id, 'Comunidad que ya no está');
  return [...nombres].map(([id, name]) => ({ id, name }));
}

async function leer(sock, plugins) {
  const todos = await gruposDelBot(sock);
  const { vinculado, apagado } = Subbot.estado();
  return {
    general: { name: U.getBotName(), prefix: U.getPrefix(), fish: Fish.modoActual(), subbot: vinculado && !apagado },
    vinculado,
    comunidades: listarComunidades(todos),
    alertas: Alertas.reparto(),
    categorias: Alertas.CATEGORIAS.map(c => [c.id, c.nombre]),
    groups: await Promise.all(todos.filter(g => !g.isCommunity).map(g => leerGrupo(sock, g))),
    bans: listarBaneados().map(({ hashes, ...b }) => b),
    roles: await leerRoles(sock),
    fb: MiembrosFB.panel.leer().ajustes,
    fbInfo: MiembrosFB.panel.leer().info,
    acceso: Acceso.niveles(permisos(plugins)),
  };
}

// ---------- Guardar ----------
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lista = x => (Array.isArray(x) ? x : []);
const idDe = x => (Array.isArray(x) ? JSON.stringify(x) : x?.id ?? x);
// Solo cuenta lo que se tocó en la página: lo que haya cambiado mientras tanto desde WhatsApp se respeta
function diferencia(antes, despues) {
  const a = lista(antes), d = lista(despues);
  return { mas: d.filter(x => !a.some(y => idDe(y) === idDe(x))), menos: a.filter(x => !d.some(y => idDe(y) === idDe(x))) };
}
const texto = (x, max, que) => {
  const t = String(x ?? '').trim();
  if (!t) throw new ErrorPanel(`${que} no puede quedar vacío.`);
  if (t.length > max) throw new ErrorPanel(`${que} es demasiado largo (máximo ${max} caracteres).`);
  return t;
};

function cambiarPalabras(g, { mas, menos }) {
  const actuales = (U.groupBannedWords[g] || []).filter(w => !menos.includes(w));
  for (const w of mas) if (!actuales.some(x => U.normalizeText(x) === U.normalizeText(w))) actuales.push(w);
  if (actuales.length) U.groupBannedWords[g] = actuales;
  else delete U.groupBannedWords[g];
  U.saveJSON('groupBannedWords.json', U.groupBannedWords);
}

function cambiarBloqueados(g, { mas, menos }) {
  const actuales = [...new Set([...(U.blockedCmds[g] || []).filter(c => !menos.includes(c)), ...mas])];
  if (actuales.length) U.blockedCmds[g] = actuales;
  else delete U.blockedCmds[g];
  U.saveJSON('blockedCmds.json', U.blockedCmds);
  for (const c of menos) delete U.blockedCmdMsgs[g]?.[c];
  if (U.blockedCmdMsgs[g] && !Object.keys(U.blockedCmdMsgs[g]).length) delete U.blockedCmdMsgs[g];
  U.saveJSON('blockedCmdMsgs.json', U.blockedCmdMsgs);
}

// Comprueba los cambios de un grupo y devuelve las tareas para aplicarlos
async function prepararGrupo(sock, plugins, a, d) {
  const g = d.id;
  const tareas = [];
  for (const [k, i] of Object.entries(INTERRUPTORES)) {
    if (d.on?.[k] === a.on?.[k]) continue;
    if (typeof d.on[k] !== 'boolean') throw new ErrorPanel('Hay un interruptor con un valor no válido.');
    if (k === 'audio' && d.on.audio && !Fish.hayClave()) throw new ErrorPanel('Falta la clave de Fish Audio en el servidor.');
    tareas.push(() => i.poner(g, d.on[k]));
  }
  if (d.warns.limit !== a.warns.limit) {
    const n = Number(d.warns.limit);
    if (!Number.isInteger(n) || n < 0 || n > 100) throw new ErrorPanel('El límite de advertencias debe ser un número de 0 a 100.');
    tareas.push(() => (n ? WarnLimit.setLimite(g, n) : WarnLimit.quitarLimite(g)));
  }
  if (d.warns.mod !== a.warns.mod) {
    const jids = String(d.warns.mod).trim() ? await buscarPersona(sock, d.warns.mod) : null;
    tareas.push(() => (jids ? WarnLimit.setMod(g, jids[0]) : WarnLimit.quitarMod(g)));
  }
  if (d.warns.stickers !== a.warns.stickers) {
    tareas.push(() => {
      if (d.warns.stickers) delete U.stickerWarnsOff[g];
      else U.stickerWarnsOff[g] = true;
      U.saveJSON('stickerWarnsOff.json', U.stickerWarnsOff);
    });
  }
  for (const [k, tipo] of Object.entries(SALUDOS)) {
    if (igual(d[k], a[k])) continue;
    const cambios = { on: d[k].on === true, texto: texto(d[k].text, 1500, `El mensaje de ${tipo}`) };
    tareas.push(() => Greetings.cambiar(g, tipo, cambios));
  }

  const auto = diferencia(a.auto, d.auto);
  const respuestas = auto.mas.map(([p, r]) => [texto(p, 80, 'La palabra'), texto(r, 1500, 'La respuesta')]);
  for (const [p] of respuestas) if (!p.startsWith('@') && !AutoReply.esPalabraValida(p)) throw new ErrorPanel(`«${p}» debe tener letras o números.`);
  for (const [p] of auto.menos) tareas.push(() => AutoReply.quitar(g, p));
  for (const [p, r] of respuestas) tareas.push(() => AutoReply.agregar(g, p, r));

  const palabras = diferencia(a.words, d.words);
  palabras.mas = palabras.mas.map(w => U.parsearPalabraBaneada(texto(w, 80, 'La palabra')));
  if (palabras.mas.some(w => !w)) throw new ErrorPanel('La palabra no puede quedar vacía.');
  if (palabras.mas.length + palabras.menos.length) tareas.push(() => cambiarPalabras(g, palabras));

  const bloqueados = diferencia(a.block, d.block);
  for (const c of bloqueados.mas) {
    if (plugins.get(c)?.name !== c || SIN_BLOQUEO.includes(c)) throw new ErrorPanel(`El comando «${String(c).slice(0, 40)}» no se puede bloquear.`);
  }
  if (bloqueados.mas.length + bloqueados.menos.length) tareas.push(() => cambiarBloqueados(g, bloqueados));

  const enlaces = diferencia(a.links, d.links);
  for (const p of enlaces.menos) tareas.push(() => Antilink.quitar(g, String(p.id).split(',')));
  for (const p of enlaces.mas) {
    const jids = await buscarPersona(sock, p);
    tareas.push(() => Antilink.permitir(g, jids.map(U.userNum)));
  }
  const silencio = diferencia(a.muted, d.muted);
  for (const p of silencio.menos) tareas.push(() => String(p.id).split(',').forEach(j => Mutes.desmutear(g, j)));
  for (const p of silencio.mas) {
    const jids = await buscarPersona(sock, p);
    tareas.push(() => jids.forEach(j => Mutes.mutear(g, j)));
  }

  const tipos = diferencia(a.silent, d.silent);
  if (tipos.mas.some(t => !Alertas.CATEGORIAS.some(c => c.id === t))) throw new ErrorPanel('Ese tipo de aviso no existe.');
  for (const t of tipos.mas) tareas.push(() => Alertas.alternarCategoria(g, t, true));
  for (const t of tipos.menos) tareas.push(() => Alertas.alternarCategoria(g, t, false));

  const horarios = diferencia(a.times, d.times);
  for (const h of horarios.menos) tareas.push(() => Scheduler.remove(h[4], g));
  for (const [action, hora, aviso, mensaje] of horarios.mas) {
    const t = Scheduler.parseTime(hora);
    if (!t || !['apertura', 'cierre'].includes(action) || !Object.hasOwn(AVISOS, aviso)) throw new ErrorPanel('Ese horario no es válido.');
    const [countdown, tag] = AVISOS[aviso];
    const message = String(mensaje || '').trim().slice(0, 1000) || null;
    tareas.push(() => Scheduler.add({ groupJid: g, action, time: t.time, countdown, tag, message }));
  }
  return tareas;
}

async function prepararRoles(sock, antes, despues) {
  const { mas, menos } = diferencia(antes, despues);
  const tareas = [];
  for (const [, rol, , id] of menos) {
    if (!['tester', 'owner', 'vip', 'subbot'].includes(rol) || !id) throw new ErrorPanel('Ese rol no se puede quitar desde aquí.');
    const nums = String(id).split(',');
    tareas.push(() => (rol === 'subbot' ? SU.quitar(nums) : U.quitarRol(rol, nums)));
  }
  for (const [numero, rol, duracion] of mas) {
    // tester puede ejecutar comandos en el servidor: solo se da desde WhatsApp
    if (!['owner', 'vip', 'subbot'].includes(rol) || !Object.hasOwn(DURACIONES, duracion)) throw new ErrorPanel('Ese rol no es válido.');
    if (rol === 'subbot' && duracion) throw new ErrorPanel('El acceso al subbot no puede ser temporal.');
    const jids = await buscarPersona(sock, numero);
    if (jids.some(j => U.listarPrincipal().includes(U.userNum(j)))) throw new ErrorPanel('La dueña principal ya tiene todos los permisos.');
    tareas.push(() => (rol === 'subbot' ? SU.agregar(jids.map(U.userNum)) : U.darRol(rol, jids, DURACIONES[duracion])));
  }
  return tareas;
}

function prepararBaneos(antes, despues, conocidos) {
  const tareas = [];
  const actuales = new Map(listarBaneados().map(b => [b.id, b]));
  for (const a of lista(antes)) {
    const real = actuales.get(a.id);
    if (!real) continue; // ya se desbaneó desde WhatsApp
    const d = lista(despues).find(b => b.id === a.id);
    const unir = campo => {
      const { mas, menos } = diferencia(a[campo], d?.[campo]);
      if (mas.some(id => !conocidos.has(id))) throw new ErrorPanel('Ese grupo ya no está en el bot.');
      return [...new Set([...real[campo].filter(x => !menos.includes(x)), ...mas])];
    };
    const nuevo = !d
      ? { global: false, comunidades: [], grupos: [], excepciones: [] }
      : { global: d.all === a.all ? real.all : d.all === true, comunidades: real.t === 'imagen' ? [] : unir('com'), grupos: unir('g'), excepciones: unir('off') };
    if (!nuevo.global && !nuevo.comunidades.length) nuevo.excepciones = [];
    const aviso = d && d.warn !== a.warn ? d.warn === true : real.warn;
    const [Lib, Huellas] = real.t === 'imagen' ? [ImageBans, ImageHash] : [StickerBans, StickerHash];
    tareas.push(() => {
      Lib.ajustar(real.hashes, nuevo, aviso ? true : { nowarn: true });
      for (const h of real.hashes) if (!Lib.estaBaneadoEnAlgunLado(h)) Huellas.quitar(h);
    });
  }
  return tareas;
}

// Aplica la diferencia entre `antes` y `despues` (solo traen lo que se tocó). Si algo no es válido, no cambia nada.
async function guardar(sock, plugins, { antes = {}, despues = {} }) {
  const todos = await gruposDelBot(sock);
  const conocidos = new Set(todos.map(g => g.id));
  const tareas = [];
  const a = antes.general, d = despues.general;
  let subbot = null;
  if (a && d) {
    if (a.name !== d.name) { const n = texto(d.name, 60, 'El nombre'); tareas.push(() => U.setBotName(n)); }
    if (a.prefix !== d.prefix) {
      if (!/^[^\p{L}\p{N}\s]$/u.test(d.prefix)) throw new ErrorPanel('El prefijo debe ser un solo símbolo, como ! o #.');
      tareas.push(() => U.setPrefix(d.prefix));
    }
    if (a.fish !== d.fish) {
      if (!Fish.MODOS.includes(d.fish)) throw new ErrorPanel('Ese modelo de voz no existe.');
      tareas.push(() => Fish.cambiarModo(d.fish));
    }
    if (a.subbot !== d.subbot) {
      if (d.subbot && !Subbot.estado().vinculado) throw new ErrorPanel('No hay subbot vinculado. Usa !code en privado para vincularlo.');
      subbot = d.subbot === true;
    }
  }
  if (antes.alertas && despues.alertas) {
    const { destino } = despues.alertas;
    if (destino !== antes.alertas.destino) {
      if (destino && !todos.some(g => g.id === destino && !g.isCommunity)) throw new ErrorPanel('Ese grupo ya no está en el bot.');
      tareas.push(() => Alertas.setDestino(destino));
    }
    const cambios = diferencia(antes.alertas.comunidades, despues.alertas.comunidades);
    if (cambios.mas.some(c => !listarComunidades(todos).some(x => x.id === c))) throw new ErrorPanel('Esa comunidad ya no está en el bot.');
    for (const c of cambios.mas) tareas.push(() => Alertas.setComunidad(c, true));
    for (const c of cambios.menos) tareas.push(() => Alertas.setComunidad(c, false));
  }
  for (const g of lista(despues.groups)) {
    const previo = lista(antes.groups).find(x => x.id === g.id);
    if (!previo || !conocidos.has(g.id)) throw new ErrorPanel('Ese grupo ya no está en el bot.');
    tareas.push(...await prepararGrupo(sock, plugins, previo, g));
  }
  if (antes.fb && despues.fb) {
    if (despues.fb.grupo !== antes.fb.grupo) {
      const id = await Promise.resolve(MiembrosFB.panel.resolver(String(despues.fb.grupo).trim().slice(0, 300))).catch(() => null);
      if (!id) throw new ErrorPanel('No entendí el enlace del grupo de Facebook.');
      tareas.push(() => MiembrosFB.panel.ponerGrupo(id));
    }
    const avisos = diferencia(antes.fb.avisos, despues.fb.avisos);
    if (avisos.mas.some(id => !todos.some(g => g.id === id && !g.isCommunity))) throw new ErrorPanel('Ese grupo ya no está en el bot.');
    for (const id of avisos.mas) tareas.push(() => MiembrosFB.panel.avisar(id, true));
    for (const id of avisos.menos) tareas.push(() => MiembrosFB.panel.avisar(id, false));
    // Sin esperar: Facebook puede tardar, y así la meta se calcula ya
    if (avisos.mas.length || despues.fb.grupo !== antes.fb.grupo) tareas.push(() => { setImmediate(() => MiembrosFB.vigilar(sock)); });
  }
  tareas.push(...prepararPermisos(plugins, antes.acceso, despues.acceso));
  tareas.push(...prepararBaneos(antes.bans, despues.bans, conocidos));
  tareas.push(...await prepararRoles(sock, antes.roles, despues.roles));

  for (const tarea of tareas) tarea();
  if (subbot === true) await Subbot.encender();
  if (subbot === false) Subbot.apagar();
}

module.exports = { ErrorPanel, leer, leerGrupo, prepararGrupo, guardar, comandos, permisos, mediaBaneada, gruposDelBot, listarBaneados };
