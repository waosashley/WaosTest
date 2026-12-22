const { gzipSync } = require('node:zlib');
const { GAMES } = require('@qadeer-xtech/rich/games');

const ICONOS = {
  dino: '🦖', ttt: '❌', doom: '🔫', snake: '🐍', g2048: '🔢', flappy: '🐦', breakout: '🧱',
  pong: '🏓', shooter: '🚀', stack: '🏗️', whack: '🔨', memory: '🧠', mines: '💣', connect4: '🔴',
  simon: '🎵', lights: '💡', reflex: '⚡', hillclimb: '🚗', temple: '🏃', empleo: '💼', corazon: '❤️', ajedrez: '♟️',
  pacman: '👾', tetris: '🧱', angry: '🐦', pvz: '🌻', piano: '🎹', pianotiles: '⬛', clicker: '💎'
};

const DESCRIPCIONES = {
  dino: 'Esquiva cactus', ttt: 'Tres en raya vs IA', doom: 'Zombies en 3D', snake: 'Come y crece',
  g2048: 'Une los números', flappy: 'Vuela entre tubos', breakout: 'Rompe los bloques', pong: 'Ping pong',
  shooter: 'Naves espaciales', stack: 'Apila bloques', whack: 'Golpea topos', memory: 'Encuentra pares',
  mines: 'Busca minas', connect4: 'Cuatro en línea', simon: 'Repite la secuencia', lights: 'Apaga las luces',
  reflex: 'Prueba tus reflejos', hillclimb: 'Sube colinas', temple: 'Huye y esquiva', empleo: 'Jefe final',
  corazon: 'Modo Undertale', ajedrez: 'Vs la IA', pacman: 'Come puntos y huye', tetris: 'Encaja las piezas', angry: '10 niveles de torres', pvz: '20 niveles de zombis',
  piano: 'Piano libre y canciones con notas que caen', pianotiles: 'Fichas infinitas que caen cada vez más rápido',
  clicker: 'Mejora tu núcleo, atrapa cometas y renace con más poder'
};

const CATEGORIAS = [
  { id: 'accion', titulo: '⚡ Acción', desc: 'Batallas y reflejos', juegos: ['doom', 'shooter', 'whack', 'reflex', 'temple', 'empleo', 'corazon', 'angry'] },
  { id: 'logica', titulo: '🧩 Lógica', desc: 'Rompecabezas', juegos: ['ttt', 'g2048', 'stack', 'memory', 'mines', 'connect4', 'lights', 'ajedrez', 'tetris'] },
  { id: 'musica', titulo: '🎵 Música', desc: 'Piano y ritmo', juegos: ['piano', 'pianotiles', 'simon'] },
  { id: 'progreso', titulo: '💎 Progreso', desc: 'Mejoras y niveles', juegos: ['clicker', 'pvz', 'hillclimb'] },
  { id: 'clasicos', titulo: '🕹️ Clásicos', desc: 'Arcade retro', juegos: [] },
];

function catalogo(prefijo) {
  const datos = {};
  for (const [id, juego] of Object.entries(GAMES)) {
    datos[id] = { name: juego.name, icon: ICONOS[id] || '🎮', desc: DESCRIPCIONES[id] || '', comando: `${prefijo}arcade ${id}` };
  }
  const asignados = new Set(CATEGORIAS.flatMap(c => c.juegos));
  const categorias = CATEGORIAS.map(c => ({
    ...c, juegos: (c.juegos.length ? c.juegos : Object.keys(datos).filter(id => !asignados.has(id))).filter(id => Object.hasOwn(datos, id)),
  })).filter(c => c.juegos.length);
  return { datos, categorias };
}

function seccionesArcade(categoria) {
  const { datos, categorias } = catalogo('!');
  if (!categoria) return [{ title: 'Categorías', rows: categorias.map(c => ({
    title: c.titulo, description: `${c.juegos.length} juegos`, id: `!arcade lista ${c.id}`,
  })) }];
  const c = categorias.find(item => item.id === categoria);
  if (!c) return null;
  const filas = c.juegos.map(id => {
    const { name, icon, desc, comando } = datos[id];
    return { title: `${icon} ${name}`, description: desc || 'Abrir juego', id: comando };
  });
  const secciones = [];
  for (let i = 0; i < filas.length; i += 10) {
    secciones.push({ title: i ? `${c.titulo} · ${i / 10 + 1}` : c.titulo, rows: filas.slice(i, i + 10) });
  }
  return secciones;
}

function textoArcade(prefijo) {
  const { datos, categorias } = catalogo(prefijo);
  return ['🎮 *Arcade* · Envía el comando de un juego', ...categorias.map(c =>
    `*${c.titulo}*\n${c.juegos.map(id => datos[id].comando).join('\n')}`)].join('\n\n');
}

let comprimido;
function archivoJuegos() {
  if (!comprimido) {
    const juegos = Object.fromEntries(Object.entries(GAMES).map(([id, { html }]) => [
      id, /<meta\s+name=["']viewport["']/i.test(html) ? html : '<meta name="viewport" content="width=device-width,initial-scale=1">' + html,
    ]));
    comprimido = gzipSync(JSON.stringify(juegos), { level: 9 }).toString('base64');
  }
  return comprimido;
}

function construirMenu(nombreBot = 'ARCADE', prefijo = '!') {
  const { datos, categorias } = catalogo(prefijo);
  const json = JSON.stringify({ datos, categorias }).replace(/<\//g, '<\\/');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
[hidden]{display:none!important}
body{margin:0;padding:10px;background:radial-gradient(circle at top,#2b1055,#0b0b1a 70%);color:#f5f5ff;font-family:Arial,sans-serif;min-height:100vh}
h1{margin:4px 0 2px;text-align:center;font-size:22px;letter-spacing:2px;background:linear-gradient(90deg,#ff7eb3,#7afcff);-webkit-background-clip:text;color:transparent}
.sub{text-align:center;font-size:11px;color:#ccd;margin-bottom:8px;letter-spacing:1px}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.card{background:linear-gradient(160deg,rgba(255,255,255,.12),rgba(255,255,255,.03));border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:7px 9px;text-align:left;color:#fff;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);transition:transform .15s;touch-action:manipulation}
.card:active{transform:scale(.97);background:rgba(255,126,179,.25)}
.ic{font-size:19px}
.nm{font-weight:bold;font-size:13px;margin-top:2px}
.ds{font-size:11px;color:#bcc;margin-top:2px}
.bar,.pag{display:flex;align-items:center;gap:8px;margin-bottom:7px}
.pag{justify-content:center;margin:8px 0 0;font-size:12px}
.nav{background:#ff7eb3;color:#1a0b2e;border:0;border-radius:9px;padding:6px 9px;font-weight:bold;font-size:12px;touch-action:manipulation}
.nav:disabled{opacity:.5}
#titulo,#categoria-titulo{font-weight:bold;font-size:14px}
iframe{display:block;width:100%;height:min(620px,80vh);min-height:480px;border:0;border-radius:14px;background:#000}
iframe.compacto{height:min(620px,calc(100vh - 54px));min-height:0}
#estado-juego{padding:9px 12px;border:1px solid #b5aaf870;border-radius:12px;background:#29214f;font-size:13px}
</style></head><body>
<div id="menu"><h1>${nombreBot.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'})[c])}</h1><div id="portada"><div class="sub">ARCADE · ELIGE UNA CATEGORÍA</div><div class="grid" id="categorias"></div></div>
<section id="categoria" hidden aria-labelledby="categoria-titulo"><div class="bar"><button class="nav" id="volver-categorias" type="button">← Categorías</button><span id="categoria-titulo"></span></div><div class="grid" id="grid"></div>
<div class="pag" id="paginador" hidden><button class="nav" id="anterior" type="button">← Anterior</button><span id="pagina" aria-live="polite"></span><button class="nav" id="siguiente" type="button">Siguiente →</button></div></section></div>
<div id="vista" hidden><div class="bar"><button class="nav" id="volver" type="button">← Juegos</button><span id="titulo"></span></div>
<p id="estado-juego" role="status" hidden></p><iframe id="marco" title="Juego de Arcade" sandbox="allow-scripts" hidden></iframe></div>
<script>
const {datos:JUEGOS,categorias:CATEGORIAS}=${json}, POR_PAGINA=4;
const $=id=>document.getElementById(id);
let categoria=null,pagina=0,botonCategoria,botonJuego,apertura=0,archivo;
async function cargarArchivo(){
  const bytes=Uint8Array.from(atob('${archivoJuegos()}'),c=>c.charCodeAt(0));
  const plano=new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(plano).json();
}
function tarjeta(icono,nombre,descripcion,accion){
  const b=document.createElement('button');b.type='button';b.className='card';
  for(const [clase,texto] of [['ic',icono],['nm',nombre],['ds',descripcion]]){
    if(!texto)continue;
    const linea=document.createElement('div');linea.className=clase;linea.textContent=texto;b.append(linea);
  }
  b.onclick=accion;
  return b;
}
CATEGORIAS.forEach(c=>{
  const b=tarjeta('',c.titulo,c.desc+' · '+c.juegos.length,e=>{
    botonCategoria=e.currentTarget;categoria=c;pagina=0;
    $('portada').hidden=true;$('categoria').hidden=false;pintar();$('volver-categorias').focus();
  });
  $('categorias').append(b);
});
function pintar(){
  const total=Math.ceil(categoria.juegos.length/POR_PAGINA);
  $('categoria-titulo').textContent=categoria.titulo;
  $('grid').replaceChildren(...categoria.juegos.slice(pagina*POR_PAGINA,(pagina+1)*POR_PAGINA).map(id=>{
    const j=JUEGOS[id];
    return tarjeta(j.icon,j.name,j.desc,e=>abrir(id,e.currentTarget));
  }));
  $('paginador').hidden=total<2;$('pagina').textContent=(pagina+1)+' / '+total;
  $('anterior').disabled=pagina===0;$('siguiente').disabled=pagina===total-1;
}
$('anterior').onclick=()=>{pagina--;pintar();($('anterior').disabled?$('siguiente'):$('anterior')).focus()};
$('siguiente').onclick=()=>{pagina++;pintar();($('siguiente').disabled?$('anterior'):$('siguiente')).focus()};
$('volver-categorias').onclick=()=>{
  $('categoria').hidden=true;$('portada').hidden=false;botonCategoria.focus();
};
async function abrir(id,b){
  const solicitud=++apertura;
  botonJuego=b;$('menu').hidden=true;$('vista').hidden=false;
  const j=JUEGOS[id];
  $('titulo').textContent=j.icon+' '+j.name;
  const estado=$('estado-juego'), marco=$('marco');
  estado.hidden=false;estado.textContent='Abriendo '+j.name+'…';
  $('volver').focus();
  try{
    const juegos=await (archivo??=cargarArchivo());
    if(solicitud!==apertura)return;
    if(typeof juegos[id]!=='string')throw new Error('Juego no incluido');
    marco.classList.toggle('compacto',id==='clicker');
    marco.srcdoc=juegos[id];marco.hidden=false;estado.hidden=true;
  }catch(error){
    if(solicitud!==apertura)return;
    console.error('[ARCADE]',error);
    estado.textContent='Este visor no pudo abrir el juego. En el chat puedes elegirlo con '+${JSON.stringify(`${prefijo}arcade lista`).replace(/<\//g, '<\\/')}+'.';
  }
}
$('volver').onclick=()=>{
  apertura++;$('marco').hidden=true;$('marco').removeAttribute('srcdoc');
  $('vista').hidden=true;$('menu').hidden=false;botonJuego.focus();
};
</script></body></html>`;
}

module.exports = { construirMenu, seccionesArcade, textoArcade };
