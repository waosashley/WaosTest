const U = require('../utils');
const SONIDO = require('../juegos-sonido');
const { enviarHtml } = require('../enviar-html');

const CARTAS = [
  { nivel: 'rara', rareza: 'Rara', nombre: 'Nébula', detalle: 'Exploradora de la marea estelar', tinta: '#67e8f9', sombra: '#115475', peso: 58, notas: [392, 523, 659], arte: `
<path d="M37 190Q45 141 72 130H148Q177 144 183 190L162 204H58Z" fill="#192c4c" stroke="currentColor" stroke-width="2"/>
<path d="M46 91C46 5 174 5 174 91v35c0 34-28 55-64 55s-64-21-64-55Z" fill="#233756" stroke="currentColor" stroke-width="3"/>
<path d="M57 92c0-59 106-59 106 0v18c0 27-21 45-53 45s-53-18-53-45Z" fill="#071328" stroke="#abdffc" stroke-width="2"/>
<path d="M63 93q47-40 94 0M71 112q39-28 78 0M83 131q25-16 54 0" fill="none" stroke="currentColor" stroke-width="2"/>
<path d="M77 62l4 14 14 4-14 4-4 14-4-14-14-4 14-4Z" fill="#fff"/><path d="M131 92l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="currentColor"/>
<path d="M91 180h38l-8 9H99Z" fill="currentColor"/>` },
  { nivel: 'epica', rareza: 'Épica', nombre: 'Lince Prisma', detalle: 'Espíritu del bosque de cristal', tinta: '#e9a1ff', sombra: '#6f2ba2', peso: 31, notas: [440, 554, 659, 880], arte: `
<path d="M36 21l51 40h46l51-40-8 77 19 29-34 51-51 26-51-26-34-51 19-29Z" fill="#381c58" stroke="currentColor" stroke-width="3"/>
<path d="M40 26l42 48-38 25Zm140 0-42 48 38 25Z" fill="#9d54ad"/>
<path d="M31 122l49-33 30 18 30-18 49 33-29 48-50 30-50-30Z" fill="#644199"/>
<path d="M34 123l47-10 29 20 29-20 47 10-46 19-30 47-30-47Z" fill="#c986e6"/>
<path d="M54 115l38 20-25 4Zm112 0-38 20 25 4Z" fill="#fff7fc"/>
<path d="M97 150h26l-13 13Z" fill="#21153f"/>
<path d="M110 54l15 33-15 18-15-18Z" fill="currentColor"/><path d="M110 65l5 22-5 8-5-8Z" fill="#fff7fc"/>` },
  { nivel: 'legendaria', rareza: 'Legendaria', nombre: 'Aureón', detalle: 'Guardián del último amanecer', tinta: '#ffd47a', sombra: '#97431e', peso: 11, notas: [523, 659, 784, 1047, 1319], arte: `
<path d="M21 164 5 70l67 42L57 43l50 39 36-49-2 73 74-43-14 103-45 25H64Z" fill="#612c38" stroke="currentColor" stroke-width="2"/>
<path d="M18 86l58 46 12 41-56-20Zm184-8-58 55-13 40 56-23Z" fill="#b8533e"/>
<path d="M69 94 79 48l19 28 27-3 21-27 4 54 22 17-11 38-41 8-23 42-46-38 16-39Z" fill="#b65d36" stroke="currentColor" stroke-width="3"/>
<path d="M78 103l28-38 29 24 31 30-30 1-27-12-19 38-20-17Z" fill="#ef9b52"/>
<path d="M122 105l23 10-18 6Z" fill="#fff8d5"/><path d="M126 136l30-6-9 16-31 6Z" fill="#572134"/>
<path d="M95 155l27 7-25 42-29-24Z" fill="#e77942"/>
<circle cx="111" cy="33" r="13" fill="#ffd47a"/><circle cx="111" cy="33" r="6" fill="#fff8d5"/>` },
];

function cartaHtml(fija) {
  const particulas = Array.from({ length: 20 }, (_, i) => {
    const angulo = i * Math.PI / 10;
    const radio = 115 + i % 4 * 19;
    return `<i style="--dx:${Math.round(Math.cos(angulo) * radio)}px;--dy:${Math.round(Math.sin(angulo) * radio)}px;--delay:${i % 5 * 40}ms"></i>`;
  }).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;color:#eaf1ff;background:#080e23;font:15px system-ui,sans-serif}
main{--tinta:#a7adff;--sombra:#403b8e;position:relative;isolation:isolate;overflow:hidden;min-height:450px;max-width:620px;margin:auto;padding:17px 12px 12px;text-align:center;background:radial-gradient(ellipse at 50% 46%,var(--sombra),transparent 68%),#080e23}
main::before{content:'';position:absolute;inset:0;z-index:-1;background:radial-gradient(circle,#fff 1px,transparent 1.7px) 7px 8px/67px 59px,radial-gradient(circle,#87b6ff 1px,transparent 1.5px) 29px 35px/81px 73px;opacity:.32}
.eyebrow{margin:0;color:#d4d7ff;font-size:10px;font-weight:800;letter-spacing:.28em}
h1{margin:3px 0 8px;font-size:clamp(23px,6vw,35px);letter-spacing:.045em}
.escena{display:grid;place-items:center;position:relative;padding:6px 0;perspective:1050px}
#carta{position:relative;display:block;width:min(64vw,220px);aspect-ratio:5/7;border:0;padding:0;color:inherit;background:transparent;cursor:pointer;touch-action:manipulation;transform-style:preserve-3d;transition:transform .68s cubic-bezier(.27,.75,.22,1);border-radius:20px}
#carta:focus-visible{outline:2px solid white;outline-offset:7px}
.revelada #carta{transform:rotateY(180deg)}
.cara{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:20px;border:2px solid var(--tinta);box-shadow:0 12px 50px #010513b8,inset 0 0 30px var(--sombra)}
.cara::after{content:'';position:absolute;inset:8px;pointer-events:none;border:1px solid var(--tinta);border-radius:14px;opacity:.4}
.dorso{background:repeating-linear-gradient(45deg,#c7d2fe12 0 1px,transparent 1px 14px),radial-gradient(circle,#3f4384,#0d132e 66%)}
.sello{display:grid;place-items:center;width:47%;aspect-ratio:1;border:1px solid #c5cbff;transform:rotate(45deg);box-shadow:0 0 36px #a5b4fc88,inset 0 0 28px #818cf877}
.sello span{transform:rotate(-45deg);font-size:clamp(34px,12vw,62px)}
.dorso small{margin-top:42px}
.frente{transform:rotateY(180deg);background:radial-gradient(ellipse at 50% 46%,var(--sombra),#0b132d 72%);padding:11px 8px;justify-content:space-between}
.frente::before{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at var(--x,50%) var(--y,50%),#fff9,transparent 52%),linear-gradient(112deg,transparent 19%,#54f4ff44 32%,#fc99ec42 42%,#fff5b34d 54%,transparent 69%);mix-blend-mode:screen;opacity:.48;z-index:2}
.revelada .frente::before{animation:brillo 1.06s .28s both}
.ilustracion{display:grid;place-items:center;min-height:0;flex:1;width:100%;color:var(--tinta);position:relative}
.ilustracion svg{width:93%;height:100%;min-height:0;position:absolute;filter:drop-shadow(0 0 12px var(--tinta))}
small,#rareza{font-size:10px;letter-spacing:.18em;text-transform:uppercase;font-weight:800}
#rareza{padding:5px 9px;border-radius:20px;border:1px solid currentColor;color:var(--tinta);margin-top:6px}
#nombre{font-size:clamp(18px,5.5vw,25px);line-height:1.04}
#detalle{font-size:10px;color:#d1ddfa;padding:5px 0 8px}
.halo,.particulas{position:absolute;pointer-events:none;inset:0}
.halo{inset:24% 18%;border-radius:50%;border:3px solid var(--tinta);opacity:0}
.particulas i{opacity:0;position:absolute;left:50%;top:50%;width:7px;height:7px;background:var(--tinta);box-shadow:0 0 10px var(--tinta);rotate:45deg;border-radius:1px}
.revelada .halo{animation:halo .85s .25s ease-out}
.revelada .particulas i{animation:partir .7s calc(.28s + var(--delay)) ease-out both}
.revelada[data-rareza="rara"] .particulas i:nth-child(n+7),.revelada[data-rareza="epica"] .particulas i:nth-child(n+13){display:none}
.revelada[data-rareza="legendaria"] .halo{animation-duration:1.1s;border-width:5px}
#instruccion{color:var(--tinta);font-weight:750;margin:10px 0 4px;min-height:1.4em}
.pie{margin:0;font-size:11px;color:#d4dbf2}
@keyframes brillo{0%{opacity:0;transform:translateX(-85%)}60%{opacity:.9}100%{opacity:.48;transform:translateX(0)}}
@keyframes halo{0%{opacity:.8;transform:scale(.3)}100%{opacity:0;transform:scale(1.7)}}
@keyframes partir{0%{opacity:1;transform:translate(0,0) scale(.5)}35%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.2)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
</style></head>
<body><main id="lab">
<p class="eyebrow">Laboratorio · Serie 01</p><h1>Cápsula astral</h1>
<div class="escena"><span class="halo" aria-hidden="true"></span>
<button id="carta" type="button" aria-label="Voltear carta">
<span class="cara dorso" aria-hidden="true"><span class="sello"><span>✦</span></span><small>Archivo sellado</small></span>
<span class="cara frente" aria-hidden="true"><span id="rareza"></span><span id="ilustracion" class="ilustracion"></span><strong id="nombre"></strong><span id="detalle"></span></span>
</button><div class="particulas" aria-hidden="true">${particulas}</div></div>
<p id="instruccion" role="status">Toca la carta para voltearla</p><p class="pie">Arte original · Colección de prueba · Sin premios</p>
</main><script>
${SONIDO}
const cartas=${JSON.stringify(CARTAS)}, fija=${JSON.stringify(fija)};
const $=id=>document.getElementById(id);
const lab=$('lab'), carta=$('carta'), instruccion=$('instruccion');
let abierta=false, ocupada=false;
const reduce=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function elegir(){
  if(fija)return cartas.find(c=>c.nivel===fija);
  let tirada=Math.random()*100;
  return cartas.find(c=>(tirada-=c.peso)<0);
}
function estado(texto, etiqueta){
  instruccion.textContent=texto;
  carta.setAttribute('aria-label',etiqueta);
}
function desbloquear(alTerminar){
  const fin=()=>{alTerminar?.();ocupada=false};
  if(reduce())fin();
  else setTimeout(fin,690);
}
carta.onclick=()=>{
  if(ocupada)return;
  ocupada=true;
  if(abierta){
    abierta=false;
    lab.classList.remove('revelada');
    estado('Toca la carta para voltearla','Voltear carta');
    desbloquear(()=>{
      lab.removeAttribute('style');
      delete lab.dataset.rareza;
    });
    return;
  }
  const c=elegir();
  abierta=true;
  lab.dataset.rareza=c.nivel;
  lab.style.setProperty('--tinta',c.tinta);
  lab.style.setProperty('--sombra',c.sombra);
  $('rareza').textContent=c.rareza;
  $('nombre').textContent=c.nombre;
  $('detalle').textContent=c.detalle;
  $('ilustracion').innerHTML='<svg aria-hidden="true" viewBox="0 0 220 210">'+c.arte+'</svg>';
  lab.classList.add('revelada');
  estado(c.nombre+' · '+c.rareza+' · toca para abrir otra','Abrir otra cápsula');
  c.notas.forEach((f,i)=>{if(i===0)beep(f,.18,'triangle',.04);else setTimeout(()=>beep(f,.24,'triangle',.04),i*88)});
  desbloquear();
};
carta.onpointermove=e=>{
  if(!abierta||reduce())return;
  const r=carta.getBoundingClientRect();
  if(!r.width||!r.height)return;
  carta.style.setProperty('--x',(100-(e.clientX-r.left)*100/r.width)+'%');
  carta.style.setProperty('--y',((e.clientY-r.top)*100/r.height)+'%');
};
carta.onpointerleave=()=>{carta.style.removeProperty('--x');carta.style.removeProperty('--y')};
</script></body></html>`;
}

module.exports = async function gachaExperimental({ sock, groupJid, args, reply }) {
  const fija = args[0]?.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') || '';
  if (args.length > 1 || (fija && !CARTAS.some(c => c.nivel === fija))) {
    return reply({ text: U.aPrefijo('Uso: !test gacha [rara | epica | legendaria]') });
  }
  return enviarHtml(sock, groupJid, cartaHtml(fija), { titulo: '✦ Cápsula astral · Gacha experimental' });
};
