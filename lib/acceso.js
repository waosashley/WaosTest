const U = require('./utils');
const { permiteComando } = require('./ruta-comandos');

// Quién puede usar cada comando: 'publico' (cualquiera), 'staff' (admins del grupo, owners y VIP) o 'duena' (la dueña
// principal y los testers). Se cambia en la sección Permisos de !panel; aquí solo se guarda lo que se aparta de lo normal.
const ARCHIVO = 'accesoComandos.json';
const NIVELES = ['publico', 'staff', 'duena'];

// Comandos con un filtro propio dentro de su código, más estricto que `public`. Al abrirlos desde el panel reciben
// `abierto: true` y se lo saltan.
const POR_DENTRO = {
  // Solo la dueña, los testers y los owners
  owners: 'jam listaudios playsaved saveaudio say serverstatus'.split(' '),
  // Los mismos y los VIP, pero no los admins de grupo
  staff: `banchat banuser blockcmd blockcmdlist bmute cleartmp cooldown cowners desbanaraudios dox grouplist ia2 instrumental
    join leavegc listonly miembrosfb numero ping playcall playcallweb procesos record reg search setmod setppbot staff sub subbot
    susurro unbanchat unbanuser unblockcmd warnlimit owner vip`.split(/\s+/),
  duena: 'code dominio eval fishaudio glm mediafire packall panel profile setbotname setprefix sh tester update view vnc'.split(' '),
};
// Controlan el servidor, la cuenta del bot o los roles, o dependen de sesiones del staff: su acceso no se cambia
const FIJOS = new Set('code dominio eval glm owner panel profile sh sub subbot susurro tester update view vip vnc'.split(' '));

let cambios = null;
const leidos = () => (cambios ??= U.loadJSON(ARCHIVO, {}));

const deFabrica = plugin => (POR_DENTRO.duena.includes(plugin.name) ? 'duena'
  : POR_DENTRO.staff.includes(plugin.name) || POR_DENTRO.owners.includes(plugin.name) || !plugin.public ? 'staff' : 'publico');
const esFijo = nombre => FIJOS.has(nombre);
const cambiado = nombre => (!esFijo(nombre) && Object.hasOwn(leidos(), nombre) ? leidos()[nombre] : null);
const nivel = plugin => cambiado(plugin.name) || deFabrica(plugin);

function poner(plugin, nuevo) {
  if (esFijo(plugin.name) || !NIVELES.includes(nuevo)) throw new Error('Ese permiso no se puede cambiar.');
  const todos = { ...leidos() };
  if (nuevo === deFabrica(plugin)) delete todos[plugin.name];
  else todos[plugin.name] = nuevo;
  U.saveJSON(ARCHIVO, todos);
  cambios = todos;
}

// Cualquiera puede decidir que no lo llamen, o colgar su llamada, aunque !playcall esté cerrado
const siempreLibre = (plugin, args) => plugin.name === 'playcall' && args?.length === 1 && /^(on|off|stop)$/i.test(args[0]);

// { permite, abierto }: abierto = pasa gracias al panel, así que el filtro propio del comando no cuenta
function mirar(plugin, { ids = [], args, isOwner, isAdmin, privadoPrincipal = false, subbot = false }) {
  const normal = permiteComando(plugin, { isOwner, isAdmin, privadoPrincipal, subbot });
  const puesto = cambiado(plugin.name);
  if (!puesto || siempreLibre(plugin, args)) return { permite: normal, abierto: false };
  if (puesto === 'duena') return { permite: normal && U.esPrincipalReal(...ids), abierto: false };
  // Por privado el bot principal solo atiende a su staff y los comandos preparados para ello
  if (privadoPrincipal && !normal) return { permite: false, abierto: false };
  const permite = puesto === 'publico' || !!(isOwner || isAdmin);
  return { permite, abierto: permite && NIVELES.indexOf(puesto) < NIVELES.indexOf(deFabrica(plugin)) };
}

// Lo mismo para las páginas web de comandos que de fábrica son solo de owners y VIP
function valeEnPagina(nombre, ids) {
  const puesto = cambiado(nombre);
  return puesto === 'publico' || (puesto === 'duena' ? U.esPrincipalReal(...ids) : U.isBotOwner(...ids));
}

// Secciones para el panel: [[título, [{ n, d, base, fijo, quien }]]]; quien = a quién se limita «privado» si no son también los admins. Cada comando sale una sola vez, con su nombre principal.
function secciones(plugins, creados = []) {
  const menu = plugins.get('menu');
  const vistos = new Set();
  const nombres = uso => uso.split(' / ').map(x => x.trim()).filter(x => x.startsWith('!')).map(x => plugins.get(x.slice(1).split(/\s/)[0].toLowerCase())).filter(Boolean);
  const corta = d => d.replace(/\s*\([^()]*\)/g, '').split(/[;:]|\. Ejemplo/)[0].slice(0, 110).trim();
  const ficha = (p, d = '') => ({ n: p.name, d, base: deFabrica(p), ...(esFijo(p.name) && { fijo: true }), ...(POR_DENTRO.staff.includes(p.name) && { quien: 'owners y VIP' }), ...(POR_DENTRO.owners.includes(p.name) && { quien: 'owners' }) });
  const deLista = (items, texto) => items.flatMap(([uso, d]) => nombres(uso).filter(p => !vistos.has(p.name) && vistos.add(p.name)).map(p => ficha(p, texto || (p.name === 'fishaudio' ? 'Elige si las voces usan el modelo gratis o el de pago' : corta(d)))));
  const todas = (menu?.categorias || []).map(c => [c.title, deLista(c.items, c.key === 'interacciones' && 'Interacción con alguien del grupo')]);
  const staff = deLista([...(menu?.principales || []), ...(plugins.get('cowners')?.comandos || [])]);
  todas.push(['Bot y servidor', staff]);
  for (const [titulo, comandos] of Object.entries(SIN_MENU)) {
    const nuevos = Object.entries(comandos).filter(([n]) => plugins.get(n)?.name === n && !vistos.has(n) && vistos.add(n)).map(([n, d]) => ficha(plugins.get(n), d));
    const seccion = todas.find(([t]) => t === titulo);
    if (seccion) seccion[1].push(...nuevos);
    else todas.push([titulo, nuevos]);
  }
  const otros = [...new Set(plugins.values())].filter(p => p.name && !vistos.has(p.name)).map(p => ficha(p));
  todas.push(['Stickers creados', creados.map(n => ({ n, d: 'Sticker hecho con !scustom', base: 'publico' }))], ['Otros', otros]);
  for (const [, l] of todas) l.sort((a, b) => a.n.localeCompare(b.n, 'es'));
  return todas.filter(([, l]) => l.length);
}

// Los que no salen en ningún menú: sección en la que van y qué hacen
const SIN_MENU = {
  'Moderación': {
    antilink: 'Borra los enlaces de quien no tenga permiso',
    antispam: 'Frena a quien manda muchos mensajes seguidos',
    del: 'Borra el mensaje al que respondes',
    kickc: 'Saca a alguien de toda la comunidad',
    kicknum: 'Expulsa a todos los números con un prefijo',
    listwarn: 'Quién tiene advertencias en el grupo',
    warns: 'Advertencias de una persona',
    unwarn: 'Quita una advertencia',
    alerts: 'Avisos de cambios en el grupo',
    alertsc: 'Avisos de cambios en la comunidad',
    dwarn: 'Advierte por un sticker borrado, desde el aviso',
  },
  'Stickers': {
    autoremove: 'Stickers que borran el mensaje citado, solo para admins',
    sremove: 'Stickers que borran el mensaje citado, para todo el grupo',
    borrarbaneados: 'Borra del chat los stickers baneados recientes',
    robarsticker: 'Saca los fotogramas de un sticker',
  },
  'Audio': {
    mezclar: 'Mezcla dos audios con su volumen',
    uniraudio: 'Une dos audios, uno detrás de otro',
    saturar: 'Distorsiona un audio o video',
    audiolink: 'Convierte un audio en un enlace',
    shazam: 'Reconoce una canción',
    whatmusic: 'Reconoce la canción de un audio o video',
    saveaudio: 'Guarda un audio con nombre',
    playsaved: 'Envía un audio guardado',
    listaudios: 'Lista de audios guardados',
    say: 'Hace hablar al bot',
  },
  'Multimedia y descargas': {
    buscarmanga: 'Busca mangas y los manda en PDF',
    mangacaps: 'Capítulos de un manga',
    mangapdf: 'Manda un capítulo de manga en PDF',
    fotogramas: 'Saca imágenes de un video',
    packall: 'Descarga un pack de stickers entero',
  },
  'Maker': {
    amongus: 'Tu texto en un sticker de Among Us',
    brat: 'Tu texto al estilo brat',
    logo: 'Crea un logo con tu texto',
    gay: 'Pone la bandera sobre una foto de perfil',
    fake: 'Finge que alguien escribió un mensaje',
    spoiler: 'Esconde parte del texto tras «Leer más»',
    dox: 'Datos inventados de alguien, de broma',
  },
  'Grupo': {
    add: 'Añade números al grupo',
    view: 'Reenvía una foto de una sola vista tuya, solo si es de la dueña principal',
    admins: 'Menciona a los admins',
    grupo: 'Abre o cierra el grupo',
    link: 'Enlace de invitación del grupo',
    revoke: 'Cambia el enlace de invitación',
    setname: 'Cambia el nombre del grupo',
    setdesc: 'Cambia la descripción del grupo',
    setimagen: 'Cambia la foto del grupo',
    status: 'Cómo está configurado el grupo',
    hitos: 'Celebra al llegar a cierto número de miembros',
    listanum: 'Miembros cuyo número tiene un prefijo',
  },
  'IA y HD': {
    chatgpt: 'Pregunta a la IA',
  },
  'Utilidades': {
    estado: 'Mira si un servicio de internet está caído',
    reporte: 'Manda un mensaje a la dueña del bot',
    tu: 'Lo que el bot puede ver de tu cuenta',
    menu2: 'Versión de prueba del menú',
  },
  'Bot y servidor': {
    code: 'Vincula el subbot',
    eval: 'Ejecuta código en el bot',
    profile: 'Prueba el bot como si tuvieras otro rol',
    serverstatus: 'Memoria, disco y procesador del servidor',
    procesos: 'Lo que está haciendo el bot ahora mismo',
    search: 'Busca a una persona por su número',
    listonly: 'Grupos registrados para los susurros',
    reg: 'Registra el grupo con un nombre corto',
    sub: 'Quién puede usar el subbot',
    susurro: 'Habla con alguien del grupo desde tu privado',
    miembrosfb: 'Cuenta los miembros de un grupo de Facebook',
    test: 'Laboratorio de pruebas',
    test2: 'Prueba de un tipo de mensaje',
    this: 'Estructura interna de un mensaje',
  },
};

const niveles = secciones => Object.fromEntries(secciones.flatMap(([, l]) => l.map(c => [c.n, cambiado(c.n) || c.base])));

module.exports = { NIVELES, POR_DENTRO, nivel, esFijo, deFabrica, poner, mirar, valeEnPagina, secciones, niveles };
