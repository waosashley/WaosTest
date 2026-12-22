const SONIDO = require('./juegos-sonido');

const MEJORAS = [
  { id: 'lente', icono: '◇', nombre: 'Lente prismática', base: 12, tipo: 'pulso', poder: 1 },
  { id: 'sonda', icono: '✧', nombre: 'Sonda orbital', base: 30, tipo: 'auto', poder: 1 },
  { id: 'resonador', icono: '◈', nombre: 'Resonador', base: 130, tipo: 'pulso', poder: 5 },
  { id: 'forja', icono: '✦', nombre: 'Forja lunar', base: 180, tipo: 'auto', poder: 6 },
  { id: 'prisma', icono: '⌁', nombre: 'Prisma del caos', base: 280, tipo: 'critico', poder: .02, max: 10 },
  { id: 'reactor', icono: '◎', nombre: 'Reactor de eclipse', base: 1100, tipo: 'auto', poder: 35 },
  { id: 'portal', icono: '◉', nombre: 'Portal de singularidad', base: 6400, tipo: 'auto', poder: 165 },
];
const LOGROS = [
  { id: 'pulso', nombre: 'Primer contacto', meta: 10, premio: 15 },
  { id: 'energia', nombre: 'Mil soles', meta: 1000, premio: 100 },
  { id: 'combo', nombre: 'Sin perder el ritmo', meta: 15, premio: 85 },
  { id: 'cometa', nombre: 'Cazacometas', meta: 1, premio: 45 },
  { id: 'turbo', nombre: 'Motor al rojo', meta: 1, premio: 100 },
  { id: 'ascenso', nombre: 'Más allá', meta: 1, premio: 150 },
];

module.exports = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;color:#f1eeff;background:#080b20;font:14px system-ui,sans-serif}
main{--brillo:#92a7ff;--sombra:#473d96;position:relative;isolation:isolate;overflow:hidden;min-height:100vh;max-width:680px;margin:auto;padding:17px 12px 20px;background:radial-gradient(ellipse at 50% 29%,var(--sombra),transparent 63%),#080b20}
main[data-era="nova"]{--brillo:#f4a8ff;--sombra:#6c287f}
main[data-era="eclipse"]{--brillo:#ffd67a;--sombra:#813729}
main::before{content:'';position:absolute;inset:0;z-index:-1;background:radial-gradient(circle,#fff 1px,transparent 1.7px) 7px 8px/67px 59px,radial-gradient(circle,#b8bcff 1px,transparent 1.5px) 29px 35px/81px 73px;opacity:.25;pointer-events:none}
header{text-align:center}.ceja{margin:0;color:#ded9ff;font-size:10px;font-weight:800;letter-spacing:.27em;text-transform:uppercase}
h1{margin:2px 0 0;font-size:clamp(23px,6.6vw,36px);line-height:1.04}
#energia{display:block;color:#fff4db;font-size:clamp(27px,8vw,42px);line-height:1.17;font-weight:900;font-variant-numeric:tabular-nums;margin:5px 0}
.stats{display:flex;justify-content:center;flex-wrap:wrap;gap:4px 14px;color:#e0e2ff;font-size:12px}
.arena{position:relative;display:grid;place-items:center;min-height:171px;margin:6px auto;max-width:360px;isolation:isolate}
.anillos{pointer-events:none;position:absolute;width:168px;aspect-ratio:1;border:1px dashed #d0c8ff6b;border-radius:50%;box-shadow:0 0 37px var(--sombra);animation:orbita 19s linear infinite}
.anillos::before,.anillos::after{content:'';position:absolute;width:8px;aspect-ratio:1;top:48%;border-radius:50%;background:var(--brillo);box-shadow:0 0 12px var(--brillo)}
.anillos::before{left:-4px}.anillos::after{right:-4px}
button,textarea{font:inherit}button{color:inherit;cursor:pointer;touch-action:manipulation}
button:focus-visible,summary:focus-visible,textarea:focus-visible{outline:2px solid #fff;outline-offset:3px}
#nucleo{display:grid;place-items:center;position:relative;isolation:isolate;width:120px;aspect-ratio:1;border:1px solid var(--brillo);border-radius:27px;background:conic-gradient(from 25deg,#fdacee44,#818cf833,#67e8f977,#fce69c66,#fdacee44),radial-gradient(circle,var(--sombra),#080e28 74%);box-shadow:0 0 26px var(--brillo),inset 0 0 23px #fff5;transform:rotate(45deg);transition:scale .16s;user-select:none;-webkit-tap-highlight-color:transparent}
#nucleo::before{content:'';position:absolute;inset:8px;border:1px solid #fffffb70;border-radius:19px;pointer-events:none}
#nucleo svg{width:77%;transform:rotate(-45deg);color:var(--brillo);filter:drop-shadow(0 0 9px currentColor);pointer-events:none}
#nucleo:active{scale:.91}
#nucleo.golpe{animation:pulso .26s ease-out}
.turbo #nucleo{box-shadow:0 0 48px #ffc87e,inset 0 0 29px #fff9}
#cometa{position:absolute;right:3px;top:12px;z-index:3;border:1px solid #ffe4a3;border-radius:30px;background:#45264a;color:#fff4d2;padding:8px 11px;animation:cometa .75s alternate infinite ease-in-out}
#efectos{position:absolute;inset:0;pointer-events:none}.numero{position:absolute;left:var(--x);top:var(--y);font-size:18px;font-weight:900;color:#faf4ff;text-shadow:0 1px 5px #090e35;animation:subir .65s ease-out both}
.crit{color:#ffdc81;font-size:21px}
.barra,.tienda,.panel,.navegacion{max-width:550px;margin:auto}
.barra{display:flex;gap:7px;align-items:center;margin-bottom:8px;flex-wrap:wrap;justify-content:center}
.navegacion,.pag-taller{display:flex;justify-content:center;align-items:center;gap:6px;margin:8px auto;font-size:12px}
.barra button,.panel button,.lote,.navegacion button,.pag-taller button{border:1px solid #aeb8fb65;border-radius:10px;padding:8px;background:#171e45}
.navegacion button[aria-pressed="true"]{color:#fff3d4;border-color:var(--brillo);background:#353265}
.pag-taller button:disabled{opacity:.52}
.barra button:disabled,.panel button:disabled,.mejora:disabled{opacity:.55;cursor:default}
#turbo:not(:disabled),.lista{border-color:var(--brillo);box-shadow:0 0 13px #d5bdff40}
#evento{min-height:1.3em;text-align:center;margin:3px 0 9px;color:#f8dfaf;font-size:12px}
.cab{display:flex;justify-content:space-between;align-items:center;margin:9px 0 6px}
.cab h2{margin:0;font-size:15px;letter-spacing:.05em}
#mejoras{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.mejora{background:linear-gradient(145deg,#283260,#101632);text-align:left;padding:8px;min-height:66px;border:1px solid #b1b8ff65;border-radius:12px}
.mejora b,.mejora small,.mejora span{display:block}.mejora b{line-height:1.15}.mejora small{color:#e1e4ff;margin:3px 0}.mejora .precio{font-size:11px;color:#ffdf9a}
.panel{margin-top:8px}.panel details{padding:9px;background:#151b3d;border:1px solid #7e85bd78;border-radius:10px;margin-bottom:6px}
summary{cursor:pointer;font-weight:800}.panel p{font-size:12px;color:#dce1ff;margin:6px 0}
#logros{display:grid;gap:4px;list-style:none;padding:0;margin:6px 0;font-size:12px}
textarea{display:block;width:100%;margin:7px 0;resize:vertical;min-height:48px;color:#eff4ff;background:#090f2b;border:1px solid #777ea8;border-radius:6px}
@keyframes orbita{to{transform:rotate(360deg)}}@keyframes pulso{25%{scale:1.10}to{scale:1}}
@keyframes cometa{to{transform:translate(-11px,8px)}}@keyframes subir{to{transform:translate(-40%,-55px);opacity:0}}
@media(max-height:490px){
  main{padding:9px 8px}h1{font-size:23px}#energia{font-size:28px;margin:2px 0}
  .arena{min-height:145px;margin:3px auto}.anillos{width:138px}#nucleo{width:95px}
  .navegacion,.pag-taller{margin:5px auto}#evento{margin:3px 0 5px}
}
@media(max-height:345px){
  .arena{min-height:113px}.anillos{width:108px}#nucleo{width:73px;border-radius:21px}
  .barra button,.navegacion button,.pag-taller button{padding:5px 7px}.mejora{min-height:55px;padding:5px}
}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style></head>
<body><main id="lab">
<header><p class="ceja" id="era">Archivo astral · Era orbital</p><h1>Núcleo Astral</h1>
<output id="energia" aria-label="Saldo de juego en dólares">$0 USD</output><div class="stats"><span id="por-toque">+$1 por toque</span><span id="por-segundo">$0/s</span><span id="combo">Combo ×1</span></div></header>
<nav class="navegacion" aria-label="Pantallas del clicker">
<button id="ver-nucleo" type="button" aria-controls="pantalla-nucleo" aria-pressed="true">💎 Núcleo</button>
<button id="ver-mejoras" type="button" aria-controls="pantalla-mejoras" aria-pressed="false">✦ Mejoras</button>
<button id="ver-progreso" type="button" aria-controls="pantalla-progreso" aria-pressed="false">Progreso</button></nav>
<p id="evento" role="status">Toca el núcleo para generar dólares.</p>
<section id="pantalla-nucleo" aria-label="Núcleo">
<div class="arena" id="arena"><span class="anillos" aria-hidden="true"></span>
<button id="nucleo" type="button" aria-label="Generar dólares"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4 89 43 50 96 11 43Z" fill="#12173b" stroke="currentColor" stroke-width="2"/><path d="M50 4 69 43 50 96 31 43Z" fill="currentColor" opacity=".8"/><path d="M11 43h78M50 4v92" fill="none" stroke="#fff" stroke-width="1"/><path d="M50 23l7 19 19 7-19 7-7 19-7-19-19-7 19-7Z" fill="#fff5db"/></svg></button>
<button id="cometa" type="button" hidden>☄ Atrapar</button><div id="efectos" aria-hidden="true"></div></div>
<div class="barra"><button id="turbo" type="button" disabled>Turbo 0/25</button><button id="sonido" type="button" aria-pressed="false">♪ Sonido apagado</button></div></section>
<section id="pantalla-mejoras" class="tienda" aria-label="Mejoras" hidden><div class="cab"><h2>✦ Taller orbital</h2><button class="lote" id="lote" type="button">Comprar ×1</button></div><div id="mejoras"></div>
<div class="pag-taller"><button id="mejoras-anterior" type="button" aria-label="Página anterior de mejoras">←</button><span id="mejoras-pagina" aria-live="polite"></span><button id="mejoras-siguiente" type="button" aria-label="Página siguiente de mejoras">→</button></div></section>
<section id="pantalla-progreso" class="panel" aria-label="Progreso" hidden>
<details><summary id="resumen-logros">Logros</summary><ul id="logros"></ul></details>
<details id="panel-ascenso"><summary>Ascensión · multiplicador permanente</summary><p id="asc-texto"></p><button id="ascender" type="button" disabled>Renacer</button><button id="cancelar" type="button" hidden>Cancelar</button></details>
<details><summary>Guardado y copia manual</summary><p id="guardado">El progreso se guarda localmente si este visor lo permite.</p><p>Puedes copiar un respaldo y pegarlo en otra tarjeta. Restaurar reemplaza la partida actual.</p><label for="codigo">Código de partida</label><textarea id="codigo" maxlength="4000" rows="2" spellcheck="false"></textarea><button id="exportar" type="button">Generar código</button> <button id="importar" type="button">Restaurar código</button></details>
</section></main>
<script>
${SONIDO}
const MEJORAS=${JSON.stringify(MEJORAS)}, LOGROS=${JSON.stringify(LOGROS)};
const $=id=>document.getElementById(id);
const CLAVE='waos-nucleo-astral-v1', MAX=1e24, PAUSA=2*60*60*1000;
const niveles=[1,10,Infinity];
const AVISO_COMETA='☄ ¡Cometa a la vista! Atrápalo junto al núcleo.';
const PANTALLAS=['nucleo','mejoras','progreso'], POR_PAGINA=4;
const limite=n=>Math.min(MAX,n);
const fmt=new Intl.NumberFormat('es',{maximumFractionDigits:1,notation:'compact'});
const num=n=>fmt.format(n);
const moneda=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2,notation:'compact'});
const usd=n=>moneda.format(n);
const esValido=(n,tope=MAX)=>Number.isFinite(n)&&n>=0&&n<=tope;
const nueva=ahora=>({v:1,energia:0,ganada:0,toques:0,combo:0,cometas:0,turbos:0,estrellas:0,mejoras:{},logros:[],carga:0,sonido:false,fecha:ahora});
let s=nueva(Date.now());
let combo=0, ultimoPulso=-Infinity, turboHasta=0, cometaFin=0, proximoCometa=Date.now()+24000, lote=0, confirmar=false, sinGuardado=false, proximoGuardado=0;
let paginaMejoras=0;
const filas=new Map(), estadosLogros=new Map();
const lab=$('lab'), nucleo=$('nucleo'), efectos=$('efectos');
const reducir=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function avisar(texto){$('evento').textContent=texto}
function guardar(){
  try{localStorage.setItem(CLAVE,JSON.stringify(s));sinGuardado=false}
  catch{sinGuardado=true}
  $('guardado').textContent=sinGuardado?'Este visor no permite guardar automáticamente. Usa el código para conservar la partida.':'Guardado local en este visor. No se envía al bot.';
}
function leer(obj){
  if(!obj||obj.v!==1||!obj.mejoras||!Array.isArray(obj.logros))return null;
  for(const k of ['energia','ganada','fecha'])if(!esValido(obj[k]))return null;
  for(const [k,tope] of [['toques',MAX],['combo',20],['cometas',MAX],['turbos',MAX],['estrellas',1000],['carga',25]]){
    if(!Number.isInteger(obj[k])||!esValido(obj[k],tope))return null;
  }
  const nivel={};
  for(const m of MEJORAS){
    const n=obj.mejoras[m.id]??0;
    if(!Number.isInteger(n)||!esValido(n,m.max??250))return null;
    nivel[m.id]=n;
  }
  return {...nueva(obj.fecha),energia:obj.energia,ganada:obj.ganada,toques:obj.toques,combo:obj.combo,cometas:obj.cometas,turbos:obj.turbos,estrellas:obj.estrellas,carga:obj.carga,sonido:obj.sonido===true,mejoras:nivel,logros:LOGROS.filter(l=>obj.logros.includes(l.id)).map(l=>l.id)};
}
function produccion(tipo,base){
  for(const m of MEJORAS)if(m.tipo===tipo)base+=m.poder*(s.mejoras[m.id]||0);
  return base;
}
function multiplicador(){return 1+s.estrellas*.5}
function pasiva(){return produccion('auto',0)*multiplicador()}
function toque(){return produccion('pulso',1)*multiplicador()}
function otorgar(n){s.energia=limite(s.energia+n);s.ganada=limite(s.ganada+n)}
function avanzar(ahora){
  if(ahora<=s.fecha)return;
  const desde=Math.max(ahora-PAUSA,s.fecha), normal=(ahora-desde)/1000;
  const extra=Math.max(0,Math.min(ahora,turboHasta)-desde)/1000;
  otorgar(pasiva()*(normal+2*extra));
  s.fecha=ahora;
}
function progreso(l){
  return ({pulso:s.toques,energia:s.ganada,combo:s.combo,cometa:s.cometas,turbo:s.turbos,ascenso:s.estrellas})[l.id];
}
function desbloquear(){
  for(const l of LOGROS){
    if(s.logros.includes(l.id)||progreso(l)<l.meta)continue;
    s.logros.push(l.id);
    otorgar(l.premio);
    avisar('🏅 '+l.nombre+' · +'+usd(l.premio));
  }
}
function precio(m,n){return Math.ceil(m.base*Math.pow(1.19,n))}
function oferta(m){
  const n=s.mejoras[m.id]||0,max=m.max??250;
  if(n>=max)return {cantidad:0,total:0};
  const objetivo=Math.min(niveles[lote],max-n);
  let total=0,cantidad=0;
  for(;cantidad<objetivo;cantidad++){
    const siguiente=total+precio(m,n+cantidad);
    if(lote===2&&siguiente>s.energia)break;
    total=siguiente;
  }
  return {cantidad,total:total||precio(m,n)};
}
function umbral(){return 15000*(s.estrellas+1)}
function mostrar(ahora){
  const potencia=ahora<turboHasta?3:1;
  const era=s.estrellas||s.ganada>=15000?'eclipse':s.ganada>=1000?'nova':'orbital';
  lab.dataset.era=era;lab.classList.toggle('turbo',potencia===3);
  $('era').textContent='Archivo astral · '+({orbital:'Era orbital',nova:'Supernova',eclipse:'Eclipse'})[era];
  $('energia').textContent=usd(s.energia)+' USD';
  $('por-toque').textContent='+'+usd(toque()*potencia)+' por toque';
  $('por-segundo').textContent=usd(pasiva()*potencia)+'/s';
  $('combo').textContent=ahora-ultimoPulso<1150?'Combo ×'+num(1+combo*.05):'Combo ×1';
  $('turbo').disabled=s.carga<25||potencia===3;
  $('turbo').textContent=potencia===3?'⚡ Turbo ×3 · '+Math.ceil((turboHasta-ahora)/1000)+' s':'⚡ Turbo '+s.carga+'/25';
  $('sonido').textContent=s.sonido?'♪ Sonido activado':'♪ Sonido apagado';
  $('sonido').setAttribute('aria-pressed',String(s.sonido));
  $('cometa').hidden=!(ahora<cometaFin);
  $('lote').textContent=['Comprar ×1','Comprar ×10','Comprar máximo'][lote];
  for(const m of MEJORAS){
    const {boton,info,costo}=filas.get(m.id), n=s.mejoras[m.id]||0, o=oferta(m);
    const beneficio=m.tipo==='critico'?'+'+Math.round(m.poder*100)+'% crítico':'+'+usd(m.poder)+(m.tipo==='auto'?'/s':'/toque');
    info.textContent='Nv. '+n+' · '+beneficio;
    costo.textContent=n===(m.max??250)?'Máximo':usd(o.total)+' · ×'+(o.cantidad||1);
    boton.disabled=!o.cantidad||s.energia<o.total;
  }
  for(const l of LOGROS){
    const listo=s.logros.includes(l.id);
    const formato=l.id==='energia'?usd:num;
    estadosLogros.get(l.id).textContent=(listo?'✓ ':'◇ ')+l.nombre+' · '+(listo?'conseguido':formato(Math.min(l.meta,progreso(l)))+'/'+formato(l.meta))+' · '+usd(l.premio);
  }
  $('resumen-logros').textContent='Logros · '+s.logros.length+'/'+LOGROS.length;
  $('asc-texto').textContent=s.estrellas+' ✦ · ×'+num(multiplicador())+' permanente. '+(s.estrellas===1000?'Máximo alcanzado.':usd(s.ganada)+' / '+usd(umbral())+' en esta era. Reinicia el saldo y las mejoras por +50% permanente; conserva logros.');
  $('ascender').disabled=s.estrellas>=1000||s.ganada<umbral();
  $('ascender').textContent=confirmar?'Confirmar renacer':'✦ Renacer';
  $('cancelar').hidden=!confirmar;
}
function actualizar(ahora){
  const inicial=s.energia;
  avanzar(ahora);
  if(s.energia!==inicial)desbloquear();
  if(ahora>=proximoCometa){
    cometaFin=ahora+6500;
    proximoCometa=ahora+24000;
    avisar(AVISO_COMETA);
  }else if(cometaFin&&ahora>=cometaFin){
    cometaFin=0;
    if($('evento').textContent===AVISO_COMETA)avisar('El cometa se alejó. Volverá a pasar.');
  }
  mostrar(ahora);
  if(ahora>=proximoGuardado){guardar();proximoGuardado=ahora+5000}
}
function sonido(f,d=.12){if(s.sonido)beep(f,d,'triangle',.04)}
function flotante(texto,e,critico){
  if(reducir())return;
  if(efectos.childElementCount>=9)efectos.firstElementChild.remove();
  const rect=$('arena').getBoundingClientRect();
  const n=document.createElement('span');
  const acotar=(x,max)=>Math.max(14,Math.min(max-30,x));
  n.className=critico?'numero crit':'numero';
  n.style.setProperty('--x',acotar(e.detail?e.clientX-rect.left:rect.width*.53,rect.width)+'px');
  n.style.setProperty('--y',acotar(e.detail?e.clientY-rect.top:rect.height*.42,rect.height)+'px');
  n.textContent=texto;
  efectos.append(n);
  setTimeout(()=>n.remove(),675);
  nucleo.classList.remove('golpe');void nucleo.offsetWidth;nucleo.classList.add('golpe');
}
function cambiarPartida(n,ahora){
  s=n;
  combo=0;ultimoPulso=-Infinity;turboHasta=0;cometaFin=0;
  proximoCometa=ahora+24000;confirmar=false;
  avanzar(ahora);
}
function pintarPagina(){
  const total=Math.ceil(MEJORAS.length/POR_PAGINA);
  MEJORAS.forEach((m,i)=>{filas.get(m.id).boton.hidden=Math.floor(i/POR_PAGINA)!==paginaMejoras});
  $('mejoras-pagina').textContent=(paginaMejoras+1)+' / '+total;
  $('mejoras-anterior').disabled=paginaMejoras===0;
  $('mejoras-siguiente').disabled=paginaMejoras===total-1;
}
MEJORAS.forEach(m=>{
  const boton=document.createElement('button'), nombre=document.createElement('b'), info=document.createElement('small'), costo=document.createElement('span');
  boton.type='button';boton.className='mejora';boton.dataset.mejora=m.id;
  costo.className='precio';nombre.textContent=m.icono+' '+m.nombre;
  boton.append(nombre,info,costo);$('mejoras').append(boton);filas.set(m.id,{boton,info,costo});
  boton.onclick=()=>{
    const ahora=Date.now();avanzar(ahora);
    const {cantidad,total}=oferta(m);
    if(!cantidad||total>s.energia)return;
    s.energia-=total;s.mejoras[m.id]=(s.mejoras[m.id]||0)+cantidad;
    sonido(660);avisar(m.nombre+' · +'+cantidad+' nivel'+(cantidad===1?'':'es'));
    mostrar(ahora);guardar();
  };
});
pintarPagina();
for(const id of PANTALLAS){
  $('ver-'+id).onclick=()=>{
    for(const pantalla of PANTALLAS){
      $('pantalla-'+pantalla).hidden=pantalla!==id;
      $('ver-'+pantalla).setAttribute('aria-pressed',String(pantalla===id));
    }
  };
}
$('mejoras-anterior').onclick=()=>{paginaMejoras--;pintarPagina();($('mejoras-anterior').disabled?$('mejoras-siguiente'):$('mejoras-anterior')).focus()};
$('mejoras-siguiente').onclick=()=>{paginaMejoras++;pintarPagina();($('mejoras-siguiente').disabled?$('mejoras-anterior'):$('mejoras-siguiente')).focus()};
for(const panel of $('pantalla-progreso').querySelectorAll('details')){
  panel.ontoggle=()=>{
    if(panel.open){
      for(const otro of $('pantalla-progreso').querySelectorAll('details[open]'))if(otro!==panel)otro.open=false;
    }
  };
}
LOGROS.forEach(l=>{
  const li=document.createElement('li');
  $('logros').append(li);estadosLogros.set(l.id,li);
});
nucleo.onclick=e=>{
  const ahora=Date.now();avanzar(ahora);
  combo=ahora-ultimoPulso<1150?Math.min(20,combo+1):1;
  ultimoPulso=ahora;s.combo=Math.max(s.combo,combo);s.toques=limite(s.toques+1);
  if(ahora>=turboHasta)s.carga=Math.min(25,s.carga+1);
  const critico=Math.random()<produccion('critico',.07);
  const cantidad=toque()*(1+combo*.05)*(critico?3:1)*(ahora<turboHasta?3:1);
  otorgar(cantidad);flotante((critico?'✦ ':'+')+usd(cantidad),e,critico);
  sonido(critico?820:305+combo*9);desbloquear();mostrar(ahora);
};
$('turbo').onclick=()=>{
  const ahora=Date.now();avanzar(ahora);
  if(s.carga<25||ahora<turboHasta)return;
  s.carga=0;s.turbos=limite(s.turbos+1);turboHasta=ahora+8000;
  sonido(784,.24);avisar('⚡ Ocho segundos con producción ×3.');desbloquear();mostrar(ahora);guardar();
};
$('cometa').onclick=()=>{
  const ahora=Date.now();avanzar(ahora);
  if(!cometaFin||ahora>=cometaFin)return;
  const premio=30+(15*pasiva()+4*toque());cometaFin=0;s.cometas=limite(s.cometas+1);
  otorgar(premio);s.carga=Math.min(25,s.carga+8);
  sonido(988,.28);avisar('☄ Cometa atrapado · +'+usd(premio));desbloquear();mostrar(ahora);guardar();
};
$('lote').onclick=()=>{lote=(lote+1)%niveles.length;mostrar(Date.now())};
$('sonido').onclick=()=>{s.sonido=!s.sonido;sonido(523);mostrar(Date.now());guardar()};
$('ascender').onclick=()=>{
  const ahora=Date.now();avanzar(ahora);
  if(s.estrellas>=1000||s.ganada<umbral())return;
  if(!confirmar){confirmar=true;avisar('Confirma para reiniciar las mejoras de esta era.');mostrar(ahora);return}
  cambiarPartida({...nueva(ahora),estrellas:s.estrellas+1,logros:s.logros,sonido:s.sonido},ahora);
  sonido(1047,.38);avisar('✦ Nueva era · multiplicador ×'+num(multiplicador()));desbloquear();mostrar(ahora);guardar();
};
$('cancelar').onclick=()=>{confirmar=false;avisar('Sigues en tu era actual.');mostrar(Date.now())};
$('exportar').onclick=()=>{
  avanzar(Date.now());desbloquear();guardar();
  const campo=$('codigo');campo.value=btoa(JSON.stringify(s));campo.select();
  avisar('Código listo. Copia el texto seleccionado.');
};
$('importar').onclick=()=>{
  const ahora=Date.now();
  try{
    const n=leer(JSON.parse(atob($('codigo').value.trim())));
    if(!n)throw new Error('Partida inválida');
    n.fecha=Math.min(ahora,n.fecha);
    cambiarPartida(n,ahora);
  }catch{avisar('Código no válido. Tu partida no cambió.');return}
  avisar('Partida restaurada.');desbloquear();mostrar(ahora);guardar();
};
try{
  const guardado=localStorage.getItem(CLAVE);
  if(guardado){
    const n=leer(JSON.parse(guardado));
    if(!n)throw new Error('Partida inválida');
    const ahora=Date.now(), antes=n.energia;
    n.fecha=Math.min(ahora,n.fecha);
    cambiarPartida(n,ahora);
    if(s.energia>antes)avisar('Tus máquinas generaron +'+usd(s.energia-antes)+' mientras no estabas.');
  }
}catch{avisar('No se pudo leer el guardado local. Puedes usar una copia manual.')}
actualizar(Date.now());
setInterval(()=>actualizar(Date.now()),250);
window.addEventListener('pagehide',()=>{avanzar(Date.now());guardar()});
</script></body></html>`;
