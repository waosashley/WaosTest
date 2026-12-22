const SONIDO = require('./juegos-sonido');
const { canciones } = require('./juegos-piano-ritmo');

module.exports = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;padding:10px;background:#102527;color:#effffa;font:15px system-ui,sans-serif}
main{max-width:460px;margin:auto;padding:10px;border:1px solid #47716a;border-radius:16px;background:#163638}
h1{font-size:21px;margin:0}p{margin:6px 0}
.barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}
button,select{font:inherit}select,#inicio{padding:7px;border-radius:8px;border:1px solid #739e94;background:#163638;color:#fff}
#tablero{position:relative;height:min(56vh,510px);min-height:140px;background:#d9ece7;isolation:isolate;overflow:hidden;border-radius:10px;touch-action:manipulation}
#tablero::after{content:'';position:absolute;inset:auto 0 0;height:3px;background:#fbc369;z-index:2;pointer-events:none}
.fila{position:absolute;left:0;right:0;height:25%;display:flex;transform:translateY(-100%)}
.celda{width:25%;border:1px solid #b5cec8;background:#effffa;color:#1f4945;font-size:16px;padding:0;touch-action:manipulation}
.oscura{background:#193e42;color:#c5f8ee;border-color:#153238;font-weight:bold}
.activa{background:#126765;color:#fff}
.hecha{background:#b4e8cf;color:#154238;pointer-events:none}
button:focus-visible,select:focus-visible{outline:2px solid #ffbd52;outline-offset:-3px}
</style></head>
<body><main>
<h1>🎹 Piano Tiles Arcade</h1>
<p>Modo infinito: la canción se repite y acelera con cada acierto. Toca solo las fichas oscuras, de abajo hacia arriba, sin dejar escapar ninguna.</p>
<div class="barra"><select id="cancion" aria-label="Canción"></select><button type="button" id="inicio">▶ Empezar</button></div>
<p id="marcador" role="status">0 fichas</p>
<div id="tablero" aria-label="Tablero de cuatro columnas"></div>
<p id="estado" role="status">También puedes usar las teclas 1, 2, 3 y 4.</p>
</main><script>
${SONIDO}
const canciones=${JSON.stringify(canciones)};
const selector=document.getElementById('cancion'), inicio=document.getElementById('inicio');
const tablero=document.getElementById('tablero'), marcador=document.getElementById('marcador'), estado=document.getElementById('estado');
let partida=null;
canciones.forEach(({titulo},i)=>selector.add(new Option(titulo,i)));

function terminar(mensaje){
  if(!partida)return;
  const {frame,puntos}=partida;
  cancelAnimationFrame(frame);
  partida=null;
  tablero.replaceChildren();
  selector.disabled=false;
  inicio.textContent='↻ Volver a jugar';
  estado.textContent=mensaje+' · '+puntos+' fichas.';
}
function objetivo(p){return p.filas.find(f=>!f.hecha)}
function posicion(p,i){return 85+p.avance-i*25}
function pintar(p){
  while(p.filas.length&&posicion(p,p.filas[0].i)>=125)p.filas.shift().nodo.remove();
  while(posicion(p,p.proxima-1)>0)agregarFila(p);
  const siguiente=objetivo(p);
  p.filas.forEach(f=>{
    const y=posicion(p,f.i);
    if(y<=0)return;
    if(!f.nodo.isConnected)tablero.appendChild(f.nodo);
    f.nodo.style.top=y+'%';
    f.nodo.children[f.columna].classList.toggle('activa',f===siguiente);
  });
}
function ciclo(ahora){
  const p=partida;
  if(!p)return;
  const dt=Math.max(0,ahora-p.ultimo);
  p.ultimo=ahora;
  p.avance+=dt*(.036+.084*p.puntos/(105+p.puntos));
  if(posicion(p,objetivo(p).i)>=120){terminar('Se escapó una ficha');return;}
  pintar(p);
  p.frame=requestAnimationFrame(ciclo);
}
function pulsar(fila,columna){
  const p=partida;
  if(!p||fila.hecha||!fila.nodo.isConnected)return;
  if(fila!==objetivo(p)||columna!==fila.columna){
    terminar(columna!==fila.columna?'Tocaste una ficha clara':'Toca primero la ficha oscura de abajo');
    return;
  }
  fila.hecha=true;
  fila.nodo.children[columna].classList.add('hecha');
  beep(440*Math.pow(2,(fila.nota-9)/12),Math.min(.6,fila.duracion*60/p.bpm),'triangle',.13);
  marcador.textContent=(++p.puntos)+' fichas';
  pintar(p);
}
function agregarFila(p){
  const i=p.proxima++;
  const [nota,duracion]=p.notas[i%p.notas.length];
  const columna=(p.anterior+1+Math.floor(Math.random()*(p.anterior<0?4:3)))%4;
  p.anterior=columna;
  const nodo=document.createElement('div');
  nodo.className='fila';
  const fila={i,nota,duracion,columna,nodo,hecha:false};
  for(let c=0;c<4;c++){
    const b=document.createElement('button');
    b.type='button';b.className='celda'+(c===columna?' oscura':'');
    b.setAttribute('aria-label',(c===columna?'Oscura':'Clara')+' · columna '+(c+1));
    b.onclick=()=>pulsar(fila,c);
    nodo.appendChild(b);
  }
  p.filas.push(fila);
}
function empezar(){
  if(partida){terminar('Partida detenida');return;}
  const {titulo,notas,bpm}=canciones[Number(selector.value)];
  partida={filas:[],notas,bpm,proxima:0,anterior:-1,puntos:0,avance:0,ultimo:performance.now()};
  selector.disabled=true;
  inicio.textContent='■ Detener';
  marcador.textContent='0 fichas';
  estado.textContent=titulo+' · toca la ficha oscura de abajo';
  pintar(partida);
  partida.frame=requestAnimationFrame(ciclo);
}
inicio.onclick=empezar;
window.addEventListener('keydown',e=>{
  if(!partida||e.repeat||e.ctrlKey||e.altKey||e.metaKey||!(/^[1-4]$/.test(e.key)))return;
  e.preventDefault();
  pulsar(objetivo(partida),Number(e.key)-1);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)terminar('Partida detenida al salir del visor')});
</script></body></html>`;
