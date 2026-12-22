const sharp = require('sharp');
const { prepareWAMessageMedia } = require('@whiskeysockets/baileys');
const { GAMES } = require('@qadeer-xtech/rich/games');
const U = require('../utils');
const { ICONOS, DESCRIPCIONES } = require('../menu-arcade');
const arcade = require('../../plugins/arcade');
const { sendMenu } = require('../../plugins/menu');

const BASE = '!test arcade';
const CATEGORIAS = [
  { id: 'accion', titulo: '⚡ Acción y reflejos', juegos: ['doom', 'flappy', 'shooter', 'whack', 'reflex', 'temple', 'empleo', 'corazon', 'angry', 'pvz'] },
  { id: 'logica', titulo: '🧩 Lógica y estrategia', juegos: ['ttt', 'g2048', 'stack', 'memory', 'mines', 'connect4', 'lights', 'ajedrez', 'tetris'] },
  { id: 'musica', titulo: '🎵 Música y ritmo', juegos: ['simon', 'piano', 'pianotiles'] },
];
const clasificados = new Set(CATEGORIAS.flatMap(c => c.juegos));
CATEGORIAS.push({ id: 'clasicos', titulo: '🕹️ Clásicos y otros', juegos: Object.keys(GAMES).filter(id => !clasificados.has(id)) });

const ALIAS = new Map([['tiles', 'pianotiles'], ['undertale', 'corazon']]);
const AYUDA = {
  piano: 'Toca las teclas o gira el teléfono para ampliar el teclado. En Modo Ritmo, toca cada nota al llegar a la línea.',
  pianotiles: 'Toca las fichas oscuras de abajo hacia arriba. La canción se repite y acelera; una ficha clara o una escapada termina la partida.',
  angry: 'Arrastra el pájaro hacia atrás y suéltalo para lanzarlo contra la torre.',
  corazon: 'Arrastra el dedo para mover el corazón y esquiva los ataques hasta que termine el tiempo.',
  pvz: 'Selecciona una planta y toca una casilla para colocarla. Recoge sol para seguir plantando.',
};

const PORTADA = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 640 320">
<defs><linearGradient id="f" x2="1" y2="1"><stop stop-color="#110c32"/><stop offset="1" stop-color="#2c1357"/></linearGradient></defs>
<rect width="640" height="320" fill="url(#f)"/>
<rect x="22" y="22" width="596" height="276" rx="18" fill="none" stroke="#9964ff" stroke-width="2"/>
<path d="M24 229h592M24 251h592M24 275h592M87 228l-28 68m110-68-18 68m97-68-9 68m80-68v68m71-68 9 68m70-68 18 68m64-68 28 68" stroke="#7d52c9" opacity=".32"/>
<text x="54" y="106" fill="#70f5eb" font-family="sans-serif" font-size="21" letter-spacing="6">LABORATORIO</text>
<text x="50" y="188" fill="#fff5ff" font-family="sans-serif" font-size="76" font-weight="bold" letter-spacing="3">ARCADE</text>
<path d="M503 123h31v18h18v31h-18v18h-31v-18h-18v-31h18z" fill="#ed6cbc"/>
<path d="M513 135h11v14h14v11h-14v14h-11v-14h-14v-11h14z" fill="#251448"/>
</svg>`;
let imagenPortada;

async function cabecera(sock) {
  try {
    imagenPortada ||= await sharp(Buffer.from(PORTADA)).png().toBuffer();
    const { imageMessage } = await prepareWAMessageMedia({ image: imagenPortada }, { upload: sock.waUploadToServer });
    return { title: 'Arcade Lab', hasMediaAttachment: true, imageMessage };
  } catch (e) {
    console.error('[TEST-ARCADE-PORTADA]', e.message);
    return { title: 'Arcade Lab', hasMediaAttachment: false };
  }
}

const fila = (title, description, id) => ({ title, description, id });
const seccion = (title, ...rows) => ({ title, rows });
const volver = seccion('Navegación', fila('↩️ Categorías', 'Volver al catálogo', BASE));
const titulo = id => `${ICONOS[id] || '🎮'} ${GAMES[id].tab}`;

async function tarjeta(ctx, { body, sections, buttonTitle, portada }, texto) {
  const { sock, groupJid, reply } = ctx;
  // El subbot solo enruta comandos escritos y no procesa selecciones nativas.
  if (!texto && !('sockPrincipal' in ctx)) {
    try {
      return await sendMenu({
        sock, groupJid, body, sections, buttonTitle,
        header: portada ? await cabecera(sock) : { title: 'Arcade Lab', hasMediaAttachment: false },
        footer: `🧪 Experimental · ${BASE} texto`,
      });
    } catch (e) {
      console.error('[TEST-ARCADE]', e.message);
    }
  }
  const opciones = sections.flatMap(s => s.rows.map(r => {
    const navegacion = r.id === BASE || /^!test arcade (categoria|ficha|ayuda) /.test(r.id);
    return `• ${r.title} — ${r.id}${navegacion ? ' texto' : ''}`;
  }));
  return reply({ text: U.aPrefijo(`${body}\n\n${opciones.join('\n')}`) });
}

module.exports = async function arcadeExperimental(ctx) {
  const { args, groupJid, isOwner, reply } = ctx;
  if (!isOwner && U.blockedCmds[groupJid]?.includes(arcade.name)) {
    return reply({ text: U.blockedCmdMsgs[groupJid]?.[arcade.name] || '❌ Arcade está bloqueado en este grupo.' });
  }
  const [accion, valor] = args.map(a => a.toLowerCase());
  if (!accion || accion === 'texto') {
    const categorias = CATEGORIAS.map(c => fila(c.titulo, `${c.juegos.length} juegos`, `${BASE} categoria ${c.id}`));
    return tarjeta(ctx, {
      body: '🎮 *ARCADE LAB*\nElige una categoría, abre la ficha de un juego y empieza la partida.',
      sections: [seccion('Categorías', ...categorias)],
      buttonTitle: 'Explorar juegos',
      portada: true,
    }, accion === 'texto');
  }

  if (accion === 'categoria') {
    const categoria = CATEGORIAS.find(c => c.id === valor);
    if (!categoria) return reply({ text: U.aPrefijo(`❌ Categoría no encontrada. Usa ${BASE}.`) });
    const juegos = categoria.juegos.map(id => fila(titulo(id), DESCRIPCIONES[id] || 'Juego de Arcade', `${BASE} ficha ${id}`));
    const sections = [];
    for (let i = 0; i < juegos.length; i += 10) sections.push(seccion(i ? `Juegos · ${i / 10 + 1}` : 'Juegos', ...juegos.slice(i, i + 10)));
    return tarjeta(ctx, {
      body: `*${categoria.titulo}*\nElige un juego para ver su ficha.`,
      sections: [...sections, volver],
      buttonTitle: 'Ver juegos',
    }, args[2]?.toLowerCase() === 'texto');
  }

  const pedido = accion === 'ficha' || accion === 'ayuda' ? valor : accion;
  const id = ALIAS.get(pedido) ?? pedido;
  if (!Object.hasOwn(GAMES, id)) {
    return reply({ text: U.aPrefijo(`❌ Juego no encontrado. Abre ${BASE} o usa ${BASE} piano.`) });
  }
  if (accion === 'ficha' || accion === 'ayuda') {
    const categoria = CATEGORIAS.find(c => c.juegos.includes(id));
    const descripcion = DESCRIPCIONES[id] || 'Juego de Arcade';
    const ayuda = AYUDA[id] || `${descripcion}. Sigue las indicaciones en pantalla al iniciar el juego.`;
    const navegacion = seccion('Navegación', fila('↩️ Volver a la categoría', categoria.titulo, `${BASE} categoria ${categoria.id}`));
    const acciones = [fila('▶️ Jugar', 'Abrir a pantalla completa', `${BASE} ${id}`)];
    if (accion === 'ficha') acciones.push(fila('❔ Cómo jugar', 'Ver las instrucciones', `${BASE} ayuda ${id}`));
    return tarjeta(ctx, {
      body: `*${titulo(id)}*\n${accion === 'ayuda' ? ayuda : descripcion}`,
      sections: [seccion('Acciones', ...acciones), navegacion],
      buttonTitle: 'Ver acciones',
    }, args[2]?.toLowerCase() === 'texto');
  }

  return arcade.run({ ...ctx, args: [id] });
};
