const { codigoRitmo } = require('./juegos-piano-ritmo');

module.exports = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;padding:12px;background:#110d1f;color:#faf4ff;font:15px system-ui,sans-serif}
.piano{max-width:680px;margin:auto;padding:14px;border:1px solid #55436e;border-radius:20px;background:linear-gradient(145deg,#2c1c47,#191429)}
h1{margin:0;font-size:23px}p{margin:6px 0 12px;color:#e3d3f0}
.controles{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
button,select{font:inherit}button{cursor:pointer}select,.control{padding:7px 10px;border:1px solid #8a75a0;border-radius:9px;background:#302047;color:#fff}
#octava{min-width:4.5em;text-align:center}#teclas{position:relative;display:flex;height:clamp(124px,42vh,230px);touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.nota{border:1px solid #8d799e;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;padding:0 0 10px;font-size:clamp(11px,3vw,16px);font-weight:bold;touch-action:none}
.blanca{width:var(--blanca);background:#fbf6ff;color:#261538;border-radius:0 0 9px 9px}
.negra{position:absolute;top:0;width:var(--negra);height:62%;z-index:1;transform:translateX(-50%);border-color:#120d20;background:#211632;color:#fff;border-radius:0 0 7px 7px}
.nota[hidden],.control[hidden]{display:none}
.nota.activa{background:#d093ff;color:#261538}
.atajo{font-size:.68em;opacity:.72;margin-top:3px}
.nota:focus-visible,.control:focus-visible,select:focus-visible{outline:2px solid #e6adff;outline-offset:-3px}
#estado{margin:10px 0 0;min-height:1.4em;font-size:13px}
.amplio .piano{max-width:none;padding:9px}
.amplio h1{font-size:18px}
.amplio .ayuda{display:none}
.amplio .controles{margin:6px 0}
.amplio #teclas{height:clamp(116px,58vh,280px)}
.girado body{padding:0;overflow:hidden}
.girado .piano{position:fixed;top:0;left:100vw;width:100vh;height:100vw;transform:rotate(90deg);transform-origin:top left;overflow:auto;border-radius:0}
.girado #teclas{height:clamp(116px,58vw,280px)}
.girado .nota{font-size:clamp(11px,2.4vh,16px)}
#ritmo-panel{margin-bottom:6px}
#ritmo-panel .controles{margin:0 0 4px}
#juicio,#marcador{font-size:13px;margin:3px 0}
#pista{position:relative;overflow:hidden;height:clamp(114px,32vh,260px);background:#1b132c;border-radius:10px 10px 0 0}
#pista::after{content:'';position:absolute;top:92%;width:100%;height:2px;background:#ffe38a}
#pista[hidden]{display:none}
.nota-caida{position:absolute;transform:translate(-50%,-50%);border-radius:8px;background:#d093ff;color:#241335;text-align:center;padding:3px 0;font-size:12px;font-weight:bold}
.ritmo #teclas{height:clamp(62px,23vh,140px)}
.ritmo.girado #teclas{height:clamp(62px,23vw,140px)}
.ritmo.girado #pista{height:clamp(94px,32vw,260px)}
.ritmo .nota{position:static;width:var(--carril);height:100%;transform:none}
.ritmo #bajar,.ritmo #subir,.ritmo #octava{display:none}
</style></head>
<body><main class="piano">
<h1>🎹 Piano Arcade</h1>
<p class="ayuda">Toca varias teclas para formar acordes. Gira el teléfono para ver dos octavas.</p>
<div class="controles">
<button type="button" class="control" id="bajar" aria-label="Bajar una octava">−</button>
<span id="octava" aria-live="polite"></span>
<button type="button" class="control" id="subir" aria-label="Subir una octava">+</button>
<label>Timbre <select id="timbre"><option value="piano">Piano suave</option><option value="sinte">Sintetizador</option></select></label>
<button type="button" class="control" id="girar" aria-pressed="false">↻ Girar</button>
<button type="button" class="control" id="modo-ritmo" aria-pressed="false">🎵 Modo Ritmo</button>
</div>
<div id="ritmo-panel" hidden>
<div class="controles">
<select id="cancion" aria-label="Canción"></select>
<select id="velocidad" aria-label="Velocidad"><option value="lento">Práctica</option><option value="normal">Normal</option></select>
<button type="button" class="control" id="iniciar-ritmo">▶ Empezar</button>
</div>
<p id="marcador"></p><p id="juicio" role="status"></p>
</div>
<div id="pista" aria-hidden="true" hidden></div>
<div id="teclas" aria-label="Teclado de piano"></div>
<p id="estado" role="status">Toca una nota para activar el sonido.</p>
</main><script>
const solfeo=['Do','Do♯','Re','Re♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si'];
const notas=[...solfeo,...solfeo,'Do'];
const atajos='awsedftgyhujk1234567890-=';
const teclas=document.getElementById('teclas'), estado=document.getElementById('estado');
const timbre=document.getElementById('timbre'), bajar=document.getElementById('bajar'), subir=document.getElementById('subir');
const girar=document.getElementById('girar');
const voces=new Map(), botones=[];
let octava=4, audio, rotacionManual=false, cantidad=13;
const negra=i=>notas[i].endsWith('♯');
const nombre=i=>notas[i]+(octava+Math.floor(i/12));
const frecuencia=i=>440*Math.pow(2,((octava+1)*12+i-69)/12);
notas.forEach((nota,i)=>{
  const tecla=document.createElement('button');
  tecla.type='button';
  tecla.dataset.nota=i;
  tecla.className='nota '+(negra(i)?'negra':'blanca');
  tecla.textContent=nota;
  const atajo=document.createElement('span');
  atajo.className='atajo';atajo.textContent=atajos[i].toUpperCase();atajo.setAttribute('aria-hidden','true');
  tecla.appendChild(atajo);teclas.appendChild(tecla);botones.push(tecla);
});
function mostrarOctava(){
  document.getElementById('octava').textContent='Octava '+octava;
  botones.forEach((tecla,i)=>tecla.setAttribute('aria-label',nombre(i)));
  bajar.disabled=octava===2;subir.disabled=octava===6;
}
function quitarVoz(id){
  const voz=voces.get(id);
  if(!voz)return;
  voces.delete(id);
  if(![...voces.values()].some(v=>v.i===voz.i))botones[voz.i].classList.remove('activa');
  return voz;
}
function soltar(id){
  const voz=quitarVoz(id);
  if(!voz)return;
  const t=audio.currentTime;
  const nivel=voz.g.gain;
  if(nivel.cancelAndHoldAtTime)nivel.cancelAndHoldAtTime(t);
  else {nivel.cancelScheduledValues(t);nivel.setValueAtTime(Math.max(nivel.value,0.0001),t);}
  nivel.exponentialRampToValueAtTime(0.0001,t+0.12);
  voz.o.stop(t+0.13);
}
function detener(){for(const id of voces.keys())soltar(id)}
function tocar(id,i){
  if(botones[i].hidden)return;
  if(voces.get(id)?.i===i)return;
  soltar(id);
  puntuar(i);
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC){estado.textContent='Este visor no dispone de audio sintetizado.';return;}
    if(!audio)audio=new AC();
    if(audio.state!=='running')audio.resume().catch(()=>{estado.textContent='El visor no dejó activar el sonido. Toca otra tecla.'});
    const t=audio.currentTime, sinte=timbre.value==='sinte', hz=frecuencia(i);
    const o=audio.createOscillator(), g=audio.createGain();
    o.type=sinte?'square':'triangle';
    o.frequency.setValueAtTime(hz,t);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(sinte?0.035:0.065,t+0.015);
    if(!sinte)g.gain.exponentialRampToValueAtTime(0.001,t+1.5);
    o.connect(g);g.connect(audio.destination);
    o.onended=()=>{
      if(voces.get(id)?.o===o)quitarVoz(id);
      o.disconnect();g.disconnect();
    };
    o.start(t);o.stop(t+8);
    voces.set(id,{i,o,g});
    botones[i].classList.add('activa');
    estado.textContent=nombre(i)+' · '+hz.toFixed(1)+' Hz';
  }catch{estado.textContent='No pude reproducir esta nota en el visor.';}
}
function cambiarOctava(paso){detener();octava+=paso;mostrarOctava()}
bajar.onclick=()=>cambiarOctava(-1);
subir.onclick=()=>cambiarOctava(1);
mostrarOctava();

function ajustarVista(){
  const horizontal=window.innerWidth>window.innerHeight;
  if(horizontal)rotacionManual=false;
  const amplio=horizontal||rotacionManual;
  const siguiente=amplio?25:13;
  if(siguiente!==cantidad)detener();
  cantidad=siguiente;
  const raiz=document.documentElement;
  raiz.classList.toggle('amplio',amplio);
  raiz.classList.toggle('girado',rotacionManual);
  girar.hidden=horizontal;
  girar.setAttribute('aria-pressed',String(rotacionManual));
  girar.textContent=rotacionManual?'↶ Vertical':'↻ Girar';
  const ancho=100/(amplio?15:8);
  teclas.style.setProperty('--blanca',ancho+'%');
  teclas.style.setProperty('--negra',(ancho*.64)+'%');
  if(ritmo)teclas.style.setProperty('--carril',(100/carriles.length)+'%');
  let blancas=0;
  botones.forEach((tecla,i)=>{
    tecla.hidden=ritmo?!carriles.includes(i):i>=cantidad;
    if(negra(i))tecla.style.left=(blancas*ancho)+'%';
    else blancas++;
  });
}
${codigoRitmo}
girar.onclick=()=>{rotacionManual=!rotacionManual;ajustarVista()};
window.addEventListener('resize',ajustarVista);
ajustarVista();

function indice(el){const b=el?.closest?.('button[data-nota]');return b&&teclas.contains(b)?Number(b.dataset.nota):-1;}
function deslizar(id,x,y){
  if(ritmo||!voces.has(id))return;
  const i=indice(document.elementFromPoint(x,y));
  if(i>=0)tocar(id,i);
}
teclas.addEventListener('touchstart',e=>{
  for(const d of Array.from(e.changedTouches)){
    const i=indice(d.target);
    if(i>=0){e.preventDefault();tocar('t'+d.identifier,i);}
  }
},{passive:false});
teclas.addEventListener('touchmove',e=>{
  e.preventDefault();
  for(const d of Array.from(e.changedTouches))deslizar('t'+d.identifier,d.clientX,d.clientY);
},{passive:false});
for(const evento of ['touchend','touchcancel'])window.addEventListener(evento,e=>{
  for(const d of Array.from(e.changedTouches))soltar('t'+d.identifier);
});
const tactil='ontouchstart' in window;
if(window.PointerEvent){
  teclas.addEventListener('pointerdown',e=>{
    if(e.button!==0||(tactil&&e.pointerType==='touch'))return;
    const i=indice(e.target);
    if(i<0)return;
    e.preventDefault();tocar('p'+e.pointerId,i);
    if(e.isTrusted&&teclas.setPointerCapture)teclas.setPointerCapture(e.pointerId);
  });
  window.addEventListener('pointermove',e=>deslizar('p'+e.pointerId,e.clientX,e.clientY));
  for(const evento of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(evento,e=>soltar('p'+e.pointerId));
}else{
  teclas.addEventListener('mousedown',e=>{
    const i=indice(e.target);
    if(e.button===0&&i>=0){e.preventDefault();tocar('mouse',i);}
  });
  window.addEventListener('mouseup',()=>soltar('mouse'));
}
teclas.addEventListener('click',e=>{
  const i=indice(e.target);
  if(e.detail!==0||i<0)return;
  const id='a'+i;tocar(id,i);setTimeout(()=>soltar(id),180);
});
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.target?.tagName==='SELECT')return;
  const tecla=e.key.toLowerCase(), i=atajos.indexOf(tecla);
  if(tecla.length!==1||i<0||botones[i].hidden)return;
  e.preventDefault();if(!e.repeat)tocar('k'+tecla,i);
});
window.addEventListener('keyup',e=>soltar('k'+e.key.toLowerCase()));
window.addEventListener('blur',detener);
document.addEventListener('visibilitychange',()=>{if(document.hidden){detener();cerrarPartida('Partida detenida al salir del visor.')}});
</script></body></html>`;
