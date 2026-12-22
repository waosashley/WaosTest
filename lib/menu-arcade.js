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

const VIEWPORT = '<meta name="viewport" content="width=device-width,initial-scale=1">';
const CATEGORIAS = [
  { titulo: '⚡ Acción', desc: 'Batallas y reflejos', juegos: ['doom', 'shooter', 'whack', 'reflex', 'temple', 'empleo', 'corazon', 'angry'] },
  { titulo: '🧩 Lógica', desc: 'Rompecabezas', juegos: ['ttt', 'g2048', 'stack', 'memory', 'mines', 'connect4', 'lights', 'ajedrez', 'tetris'] },
  { titulo: '🎵 Música', desc: 'Piano y ritmo', juegos: ['piano', 'pianotiles', 'simon'] },
  { titulo: '💎 Progreso', desc: 'Mejoras y niveles', juegos: ['clicker', 'pvz', 'hillclimb'] },
  { titulo: '🕹️ Clásicos', desc: 'Arcade retro', juegos: [] },
];

function construirMenu(nombreBot = 'ARCADE') {
  const datos = {};
  for (const [id, juego] of Object.entries(GAMES)) {
    datos[id] = { name: juego.name, icon: ICONOS[id] || '🎮', desc: DESCRIPCIONES[id] || '', html: id === 'clicker' ? juego.html : VIEWPORT + juego.html };
  }
  const json = JSON.stringify(datos).replace(/<\//g, '<\\/');
  const asignados = new Set(CATEGORIAS.flatMap(c => c.juegos));
  const categorias = CATEGORIAS.map(c => ({
    ...c, juegos: (c.juegos.length ? c.juegos : Object.keys(datos).filter(id => !asignados.has(id))).filter(id => Object.hasOwn(datos, id)),
  })).filter(c => c.juegos.length);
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
</style></head><body>
<div id="menu"><h1>${nombreBot.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'})[c])}</h1><div id="portada"><div class="sub">ARCADE · ELIGE UNA CATEGORÍA</div><div class="grid" id="categorias"></div></div>
<section id="categoria" hidden aria-labelledby="categoria-titulo"><div class="bar"><button class="nav" id="volver-categorias" type="button">← Categorías</button><span id="categoria-titulo"></span></div><div class="grid" id="grid"></div>
<div class="pag" id="paginador" hidden><button class="nav" id="anterior" type="button">← Anterior</button><span id="pagina" aria-live="polite"></span><button class="nav" id="siguiente" type="button">Siguiente →</button></div></section></div>
<div id="vista" hidden><div class="bar"><button class="nav" id="volver" type="button">← Juegos</button><span id="titulo"></span></div><iframe id="marco" title="Juego de Arcade" sandbox="allow-scripts"></iframe></div>
<script>
const JUEGOS=${json};
const CATEGORIAS=${JSON.stringify(categorias)}, POR_PAGINA=4;
const $=id=>document.getElementById(id);
let categoria=null,pagina=0,botonCategoria,botonJuego;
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
function abrir(id,b){
  botonJuego=b;$('menu').hidden=true;$('vista').hidden=false;
  $('titulo').textContent=JUEGOS[id].name;
  $('marco').classList.toggle('compacto',id==='clicker');
  $('marco').srcdoc=JUEGOS[id].html;
  $('volver').focus();
}
$('volver').onclick=()=>{
  $('marco').srcdoc='';$('vista').hidden=true;$('menu').hidden=false;botonJuego.focus();
};
</script></body></html>`;
}

module.exports = { construirMenu };
