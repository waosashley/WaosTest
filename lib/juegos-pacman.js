const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:none}.w{max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:10px}.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.k{font-size:10px;letter-spacing:2px;color:#ffe66d}.t{font-weight:bold;font-size:16px}.s{text-align:right;font-size:12px}.cv{width:100%;max-width:294px;display:block;margin:0 auto;background:#000;border-radius:10px}.r{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:8px}button{background:#ffe66d;color:#222;border:0;border-radius:10px;padding:10px 4px;font-size:16px;font-weight:bold;width:100%}.m{margin-top:6px;font-size:12px;color:#ccc;text-align:center}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Pac-Man</div></div><div class="s"><b id="sc">0</b><br><i id="bs">BEST 0</i> · <span id="vi"></span></div></div>
<canvas id="g" class="cv" width="294" height="294"></canvas>
<div class="r"><span></span><button id="up">▲</button><span></span><button id="lf">◀</button><button id="dn">▼</button><button id="rt">▶</button></div>
<div class="m" id="m">Come todos los puntos. Las bolas grandes te dejan comerlos</div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const T=21,C=14,cv=$('g'),x=cv.getContext('2d');
const D={L:[0,-1],R:[0,1],U:[-1,0],D:[1,0]};
const OPUESTO={L:'R',R:'L',U:'D',D:'U'};
const POW=[[1,1],[1,19],[19,1],[19,19]];
const GSTART=[[9,9],[9,10],[9,11],[11,10]];
let best=0;REG.get('rich_pacman',v=>{best=+v||0;$('bs').textContent='BEST '+best});
$('bs').textContent='BEST '+best;
let pac,gh,dots,sc,vidas,over,scaredUntil,pacFrame,ganados;
function pared(r,c){if(r<0||r>=T)return true;if(c<0||c>=T)return r!==10;if(r===0||r===T-1)return true;if((c===0||c===T-1)&&r!==10)return true;return r%4===2&&c%4===2}
function puede(e,d){let r=e.r+D[d][0],c=e.c+D[d][1];if(c<0)c=T-1;if(c>=T)c=0;return !pared(r,c)}
function mover(e,d){let r=e.r+D[d][0],c=e.c+D[d][1];if(c<0)c=T-1;if(c>=T)c=0;if(pared(r,c))return false;e.r=r;e.c=c;return true}
function nuevoTablero(){dots=[];for(let r=0;r<T;r++){dots.push([]);for(let c=0;c<T;c++)dots[r].push(!pared(r,c))}}
function posicionesIniciales(){pac={r:15,c:10,d:'L',next:'L'};gh=GSTART.map(p=>({r:p[0],c:p[1],d:'U',home:p}))}
function reiniciar(){nuevoTablero();posicionesIniciales();sc=0;vidas=3;over=0;scaredUntil=0;pacFrame=0;ganados=0;$('m').textContent='Come todos los puntos. Las bolas grandes te dejan comerlos';dots[15][10]=false;GSTART.forEach(p=>dots[p[0]][p[1]]=false);POW.forEach(p=>{dots[p[0]][p[1]]=true});actualizar();guardar()}
function actualizar(){$('sc').textContent=sc;$('vi').textContent='♥'.repeat(vidas)}
function guardar(){if(sc>best){best=sc;REG.set('rich_pacman',best)}$('bs').textContent='BEST '+best}
function comer(){if(dots[pac.r][pac.c]){dots[pac.r][pac.c]=false;const esPower=POW.some(p=>p[0]===pac.r&&p[1]===pac.c);if(esPower){sc+=50;scaredUntil=Date.now()+6000;SFX.coin()}else{sc+=10}ganados++;actualizar();guardar()}
  const quedan=dots.some(f=>f.some(v=>v));if(!quedan){over=1;$('m').textContent='¡Ganaste! Toca para jugar otra vez';SFX.win()}}
function perderVida(){vidas--;SFX.hurt();actualizar();if(vidas<=0){over=1;$('m').textContent='Game over · toca para reiniciar';guardar();return}posicionesIniciales();scaredUntil=0;$('m').textContent='¡Te atraparon!'}
function tickPac(){if(over)return;if(puede(pac,pac.next))pac.d=pac.next;if(mover(pac,pac.d)){pacFrame++;comer();chocar()}}
function chocar(){for(const g of gh){if(g.r===pac.r&&g.c===pac.c){if(Date.now()<scaredUntil){sc+=200;SFX.hit();g.r=g.home[0];g.c=g.home[1];actualizar();guardar()}else{perderVida();return}}}}
function tickGhost(){if(over)return;const asustados=Date.now()<scaredUntil;for(const g of gh){let opts=['L','R','U','D'].filter(d=>puede(g,d)&&d!==OPUESTO[g.d]);if(!opts.length)opts=['L','R','U','D'].filter(d=>puede(g,d));if(!opts.length)continue;let d;if(asustados||Math.random()<0.3){d=opts[Math.random()*opts.length|0]}else{d=opts.reduce((a,b)=>{const da=Math.abs(g.r+D[a][0]-pac.r)+Math.abs(g.c+D[a][1]-pac.c);const db=Math.abs(g.r+D[b][0]-pac.r)+Math.abs(g.c+D[b][1]-pac.c);return db<da?b:a})}mover(g,d);g.d=d}chocar()}
function dibujar(){x.fillStyle='#000';x.fillRect(0,0,cv.width,cv.height);
  for(let r=0;r<T;r++)for(let c=0;c<T;c++){if(pared(r,c)){x.fillStyle='#1d3bd9';x.fillRect(c*C,r*C,C,C);continue}
    if(dots[r][c]){x.fillStyle='#ffd';const esPower=POW.some(p=>p[0]===r&&p[1]===c);x.beginPath();x.arc(c*C+C/2,r*C+C/2,esPower?(pacFrame%2?4.5:3):1.5,0,Math.PI*2);x.fill()}}
  const cx=pac.c*C+C/2,cy=pac.r*C+C/2,ang={L:Math.PI,R:0,U:-Math.PI/2,D:Math.PI/2}[pac.d],boca=(pacFrame%2)?0.4:0.05;
  x.fillStyle='#ffe66d';x.beginPath();x.moveTo(cx,cy);x.arc(cx,cy,C/2-1,ang+boca,ang+Math.PI*2-boca);x.closePath();x.fill();
  const asustados=Date.now()<scaredUntil;
  for(const g of gh){const gx=g.c*C,gy=g.r*C;x.fillStyle=asustados?'#3355ff':['#ff4d6d','#7afcff','#ffa94d','#c77dff'][gh.indexOf(g)];x.beginPath();x.arc(gx+C/2,gy+C/2-1,C/2-1,Math.PI,0);x.lineTo(gx+C-1,gy+C-1);x.lineTo(gx+1,gy+C-1);x.closePath();x.fill();x.fillStyle='#fff';x.fillRect(gx+3,gy+4,3,3);x.fillRect(gx+8,gy+4,3,3)}
}
function bucle(){dibujar();requestAnimationFrame(bucle)}
const teclas={ArrowLeft:'L',ArrowRight:'R',ArrowUp:'U',ArrowDown:'D',a:'L',d:'R',w:'U',s:'D'};
document.addEventListener('keydown',e=>{if(teclas[e.key]){e.preventDefault();pac.next=teclas[e.key]}});
[['up','U'],['dn','D'],['lf','L'],['rt','R']].forEach(([id,d])=>$(id).addEventListener('pointerdown',e=>{e.preventDefault();pac.next=d}));
let ini=null;
cv.addEventListener('pointerdown',e=>{ini={x:e.clientX,y:e.clientY};if(over)reiniciar()});
cv.addEventListener('pointerup',e=>{if(!ini)return;const dx=e.clientX-ini.x,dy=e.clientY-ini.y;if(Math.max(Math.abs(dx),Math.abs(dy))<12){ini=null;return}pac.next=Math.abs(dx)>Math.abs(dy)?(dx>0?'R':'L'):(dy>0?'D':'U');ini=null});
reiniciar();
setInterval(tickPac,130);
setInterval(tickGhost,170);
requestAnimationFrame(bucle);
</script></body>`;
