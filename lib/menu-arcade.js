const { GAMES } = require('@qadeer-xtech/rich/games');

const ICONOS = {
  dino: '🦖', ttt: '❌', doom: '🔫', snake: '🐍', g2048: '🔢', flappy: '🐦', breakout: '🧱',
  pong: '🏓', shooter: '🚀', stack: '🏗️', whack: '🔨', memory: '🧠', mines: '💣', connect4: '🔴',
  simon: '🎵', lights: '💡', reflex: '⚡', hillclimb: '🚗', temple: '🏃', empleo: '💼', corazon: '❤️', ajedrez: '♟️',
  pacman: '👾', tetris: '🧱'
};

const DESCRIPCIONES = {
  dino: 'Esquiva cactus', ttt: 'Tres en raya vs IA', doom: 'Dispara en 3D', snake: 'Come y crece',
  g2048: 'Une los números', flappy: 'Vuela entre tubos', breakout: 'Rompe los bloques', pong: 'Ping pong',
  shooter: 'Naves espaciales', stack: 'Apila bloques', whack: 'Golpea topos', memory: 'Encuentra pares',
  mines: 'Busca minas', connect4: 'Cuatro en línea', simon: 'Repite la secuencia', lights: 'Apaga las luces',
  reflex: 'Prueba tus reflejos', hillclimb: 'Sube colinas', temple: 'Huye y esquiva', empleo: 'Jefe final',
  corazon: 'Modo Undertale', ajedrez: 'Vs la IA', pacman: 'Come puntos y huye', tetris: 'Encaja las piezas'
};

const VIEWPORT = '<meta name="viewport" content="width=device-width,initial-scale=1">';

function construirMenu(nombreBot = 'ARCADE') {
  const datos = {};
  for (const [id, juego] of Object.entries(GAMES)) {
    datos[id] = { name: juego.name, icon: ICONOS[id] || '🎮', desc: DESCRIPCIONES[id] || '', html: VIEWPORT + juego.html };
  }
  const json = JSON.stringify(datos).replace(/<\//g, '<\\/');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;padding:14px;background:radial-gradient(circle at top,#2b1055,#0b0b1a 70%);color:#f5f5ff;font-family:Arial,sans-serif;min-height:100vh}
h1{margin:4px 0 2px;text-align:center;font-size:22px;letter-spacing:2px;background:linear-gradient(90deg,#ff7eb3,#7afcff);-webkit-background-clip:text;color:transparent}
.sub{text-align:center;font-size:11px;color:#aab;margin-bottom:12px;letter-spacing:1px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.card{background:linear-gradient(160deg,rgba(255,255,255,.12),rgba(255,255,255,.03));border:1px solid rgba(255,255,255,.18);border-radius:14px;padding:12px;text-align:left;color:#fff;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);transition:transform .15s}
.card:active{transform:scale(.97);background:rgba(255,126,179,.25)}
.ic{font-size:26px}
.nm{font-weight:bold;font-size:14px;margin-top:4px}
.ds{font-size:11px;color:#bcc;margin-top:2px}
#vista{display:none}
.bar{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.cab{position:relative}.fs{background:#7afcff;color:#1a0b2e;border:0;border-radius:10px;padding:6px 10px;font-weight:bold;font-size:15px}.cab .fs{position:absolute;right:0;top:0}.bar .fs{margin-left:auto}
button.volver{background:#ff7eb3;color:#1a0b2e;border:0;border-radius:10px;padding:8px 12px;font-weight:bold;font-size:14px}
#titulo{font-weight:bold;font-size:15px}
iframe{width:100%;height:min(620px,80vh);min-height:480px;border:0;border-radius:14px;background:#000}
</style></head><body>
<div id="menu"><div class="cab"><h1>${nombreBot.replace(/[<>&]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;'})[c])}</h1><button class="fs" id="fsM" title="Pantalla completa">⛶</button></div><div class="sub">ARCADE · ELIGE UN JUEGO</div><div class="grid" id="grid"></div></div>
<div id="vista"><div class="bar"><button class="volver" id="volver">← Menú</button><span id="titulo"></span><button class="fs" id="fsV" title="Pantalla completa">⛶</button></div><iframe id="marco" sandbox="allow-scripts"></iframe></div>
<script>
const JUEGOS=${json};
const grid=document.getElementById('grid');
Object.keys(JUEGOS).forEach(id=>{
  const j=JUEGOS[id];
  const b=document.createElement('button');
  b.className='card';
  b.innerHTML='<div class="ic">'+j.icon+'</div><div class="nm">'+j.name+'</div><div class="ds">'+j.desc+'</div>';
  b.onclick=()=>abrir(id);
  grid.appendChild(b);
});
function abrir(id){
  document.getElementById('menu').style.display='none';
  document.getElementById('vista').style.display='block';
  document.getElementById('titulo').textContent=JUEGOS[id].name;
  document.getElementById('marco').srcdoc=JUEGOS[id].html;
}
function pantalla(){const el=document.documentElement;const p=el.requestFullscreen?el.requestFullscreen():(el.webkitRequestFullscreen&&el.webkitRequestFullscreen());if(p&&p.catch)p.catch(()=>{})}
document.getElementById('fsM').onclick=pantalla;document.getElementById('fsV').onclick=pantalla;
document.getElementById('volver').onclick=()=>{
  document.getElementById('marco').srcdoc='';
  document.getElementById('vista').style.display='none';
  document.getElementById('menu').style.display='block';
};
</script></body></html>`;
}

module.exports = { construirMenu };
