const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:none}.w{max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:10px}.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.k{font-size:10px;letter-spacing:2px;color:#ff6b6b}.t{font-weight:bold;font-size:16px}.s{text-align:right;font-size:12px}.cv{width:100%;display:block;background:#000;border-radius:10px}.r{display:grid;grid-template-columns:1fr 1fr 1fr 1fr 1fr;gap:5px;margin-top:8px}button{background:#ff6b6b;color:#fff;border:0;border-radius:10px;padding:10px 2px;font-size:15px;font-weight:bold;width:100%}.m{margin-top:6px;font-size:12px;color:#ccc;text-align:center}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Doom 3D</div></div><div class="s"><b id="sc">0</b> pts · ♥<span id="hp">100</span><br>Ammo <span id="am">12</span> · Ola <span id="ol">1</span> · <i id="bs">BEST 0</i></div></div>
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="tl">◀</button><button id="fw">▲</button><button id="tr">▶</button><button id="bw">▼</button><button id="fi">🔫</button></div>
<div class="m" id="m">Zombies en camino. Toca 🔫 para disparar</div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=320,H=200,cv=$('g'),x=cv.getContext('2d');
const MAPA=[
"1111111111111111",
"1000000000000001",
"1000110000011001",
"1000100000001001",
"1000100000001001",
"1000000110000001",
"1000000110000001",
"1000000000000001",
"1000000000000001",
"1100000000001111",
"1000000000000001",
"1000111000000001",
"1000100000100001",
"1000000000100001",
"1000000000000001",
"1111111111111111"];
const zb=new Array(W).fill(99);
let P,zs,hp,ammo,kills,ola,best=0,fireCD=0,hurtCD=0,over=0,regen=0,keys={},sc=0;
REG.get('rich_doom3d',v=>{best=+v||0;$('bs').textContent='BEST '+best});
function celda(xx,yy){const r=Math.floor(yy),c=Math.floor(xx);if(r<0||r>15||c<0||c>15)return 1;return MAPA[r][c]==='1'?1:0}
function libre(xx,yy,rad){return !(celda(xx+rad,yy+rad)||celda(xx-rad,yy+rad)||celda(xx+rad,yy-rad)||celda(xx-rad,yy-rad))}
function actualizarCam(){P.dx=Math.cos(P.a);P.dy=Math.sin(P.a);P.px=-P.dy*0.66;P.py=P.dx*0.66}
function reiniciar(){P={x:2.5,y:2.5,a:0};actualizarCam();zs=[];hp=100;ammo=12;kills=0;ola=1;over=0;sc=0;fireCD=0;hurtCD=0;regen=0;$('m').textContent='Zombies en camino. Toca 🔫 para disparar';oleada();guardar();actualizar()}
function vacioCerca(){for(let t=0;t<200;t++){const r=1+Math.random()*14|0,c=1+Math.random()*14|0;if(MAPA[r][c]==='0'&&Math.hypot(c+0.5-P.x,r+0.5-P.y)>5)return {x:c+0.5,y:r+0.5}}return null}
function oleada(){const n=2+ola*2;for(let i=0;i<n;i++){const p=vacioCerca();if(p)zs.push({x:p.x,y:p.y,hp:2+Math.floor(ola/3),t:Math.random()*6})}}
function guardar(){if(kills>best){best=kills;REG.set('rich_doom3d',best)}$('bs').textContent='BEST '+best}
function actualizar(){$('sc').textContent=sc;$('hp').textContent=Math.max(0,Math.round(hp));$('am').textContent=ammo;$('ol').textContent=ola}
function vibrar(ms){try{if(navigator.vibrate)navigator.vibrate(ms)}catch(e){}}
function disparar(){if(over||fireCD>0)return;if(ammo<=0){$('m').textContent='Sin munición';return}
  ammo--;fireCD=8;SFX.shot();
  let mejor=null;
  for(const z of zs){const sx=z.x-P.x,sy=z.y-P.y,inv=1/(P.px*P.dy-P.dx*P.py),tx=inv*(P.dy*sx-P.dx*sy),ty=inv*(-P.py*sx+P.px*sy);
    if(ty<=0.2||Math.abs(tx/ty)>0.3)continue;if(ty>zb[W/2|0])continue;if(!mejor||ty<mejor.ty)mejor={z,ty}}
  if(mejor){const z=mejor.z;z.hp--;if(z.hp<=0){zs=zs.filter(q=>q!==z);kills++;sc+=10;SFX.coin();$('m').textContent='¡Zombie eliminado!';if(!zs.length){ola++;$('m').textContent='¡Oleada '+ola+'!';oleada()}}else{SFX.hit()}}
  guardar();actualizar()}
function tick(){
  if(over)return;
  if(fireCD>0)fireCD--;
  regen++;if(regen>=50&&ammo<12){ammo++;regen=0}
  if(keys.tl)P.a-=0.06;if(keys.tr)P.a+=0.06;
  if(keys.fw||keys.bw){const f=keys.fw?0.07:-0.05;const nx=P.x+P.dx*f,ny=P.y+P.dy*f;if(libre(nx,P.y,0.2))P.x=nx;if(libre(P.x,ny,0.2))P.y=ny}
  actualizarCam();
  if(hurtCD>0)hurtCD--;
  for(const z of zs){
    const dx=P.x-z.x,dy=P.y-z.y,d=Math.hypot(dx,dy);z.t+=0.2;
    if(d>0.55){const s=0.018;const nx=z.x+dx/d*s,ny=z.y+dy/d*s;if(libre(nx,z.y,0.2))z.x=nx;if(libre(z.x,ny,0.2))z.y=ny}
    else if(hurtCD<=0){hp-=6;hurtCD=25;SFX.hurt();vibrar(120);$('m').textContent='¡Te atacan!'}
  }
  if(hp<=0){over=1;hp=0;$('m').textContent='Game over · toca para reiniciar';guardar()}
  if(!over&&zs.length===0&&hp>0)oleada();
  actualizar()}
function render(){
  x.fillStyle='#22223a';x.fillRect(0,0,W,H/2);x.fillStyle='#3a2a1a';x.fillRect(0,H/2,W,H/2);
  for(let i=0;i<W;i++){
    const cam=2*i/W-1,rdx=P.dx+P.px*cam,rdy=P.dy+P.py*cam;
    let mx=Math.floor(P.x),my=Math.floor(P.y);
    const ddx=Math.abs(1/rdx),ddy=Math.abs(1/rdy);
    let sx,sy,sdx,sdy,side=0,hit=0,n=0;
    if(rdx<0){sx=-1;sdx=(P.x-mx)*ddx}else{sx=1;sdx=(mx+1-P.x)*ddx}
    if(rdy<0){sy=-1;sdy=(P.y-my)*ddy}else{sy=1;sdy=(my+1-P.y)*ddy}
    while(!hit&&n++<64){if(sdx<sdy){sdx+=ddx;mx+=sx;side=0}else{sdy+=ddy;my+=sy;side=1}if(celda(mx+0.5,my+0.5))hit=1}
    const perp=side===0?sdx-ddx:sdy-ddy;
    zb[i]=perp;
    const lh=Math.min(H*2,H/Math.max(perp,0.01)),y0=(H-lh)/2;
    const k=Math.max(0.25,1-perp/9),b=side?[110,90,150]:[150,120,200];
    x.fillStyle='rgb('+(b[0]*k|0)+','+(b[1]*k|0)+','+(b[2]*k|0)+')';
    x.fillRect(i,y0,1,lh)}
  const ord=zs.slice().sort((a,b)=>Math.hypot(b.x-P.x,b.y-P.y)-Math.hypot(a.x-P.x,a.y-P.y));
  for(const z of ord){
    const sx=z.x-P.x,sy=z.y-P.y,inv=1/(P.px*P.dy-P.dx*P.py),tx=inv*(P.dy*sx-P.dx*sy),ty=inv*(-P.py*sx+P.px*sy);
    if(ty<=0.2)continue;
    const scr=Math.floor(W/2*(1+tx/ty)),sh=Math.abs(Math.floor(H/ty)),top=Math.floor(H/2-sh/2+Math.sin(z.t)*2),half=sh*0.3|0;
    for(let c=scr-half;c<=scr+half;c++){if(c<0||c>=W)continue;if(zb[c]<=ty)continue;
      const cerca=Math.abs(c-scr)>half*0.7;
      x.fillStyle=cerca?'#3e7a3e':'#4caf50';x.fillRect(c,top+sh*0.3,1,sh*0.7);
      x.fillStyle='#8bc34a';x.fillRect(c,top,1,sh*0.3)}}
  x.fillStyle='#fff';x.fillRect(W/2-6,H/2,4,1);x.fillRect(W/2+2,H/2,4,1);x.fillRect(W/2,H/2-6,1,4);x.fillRect(W/2,H/2+2,1,4);
  requestAnimationFrame(render)}
function apretar(id,k){const b=$(id);const on=e=>{e.preventDefault();keys[k]=1};const off=e=>{e.preventDefault();keys[k]=0};b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointercancel',off);b.addEventListener('pointerleave',off)}
apretar('tl','tl');apretar('tr','tr');apretar('fw','fw');apretar('bw','bw');
$('fi').addEventListener('pointerdown',e=>{e.preventDefault();if(over)reiniciar();else disparar()});
cv.addEventListener('pointerdown',e=>{e.preventDefault();if(over)reiniciar();else disparar()});
document.addEventListener('keydown',e=>{const m={ArrowLeft:'tl',ArrowRight:'tr',ArrowUp:'fw',ArrowDown:'bw',a:'tl',d:'tr',w:'fw',s:'bw'};if(m[e.key]){e.preventDefault();keys[m[e.key]]=1}if(e.key===' '){e.preventDefault();disparar()}});
document.addEventListener('keyup',e=>{const m={ArrowLeft:'tl',ArrowRight:'tr',ArrowUp:'fw',ArrowDown:'bw',a:'tl',d:'tr',w:'fw',s:'bw'};if(m[e.key])keys[m[e.key]]=0});
reiniciar();
setInterval(tick,30);
requestAnimationFrame(render);
</script></body>`;
