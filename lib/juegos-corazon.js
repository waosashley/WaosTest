const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:18px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none;background:#000}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Corazón</div></div><div class="s"><b id="sc">60 s</b><i id="bs">BEST 0 s</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="m" id="m">Arrastra el dedo: el corazón te sigue</div></div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=320,H=200,BX0=70,BX1=250,BY0=24,BY1=180,DURACION=3600,cv=$('g'),x=cv.getContext('2d');
let best=0;REG.get('rich_corazon',v=>{best=+v||0;$('bs').textContent='BEST '+best+' s'});
$('bs').textContent='BEST '+best+' s';
let S,origen=null,actual=null,dir=null;
function reset(){S={hx:160,hy:110,hp:20,inv:0,f:0,bul:[],t:0,over:0,won:0,pat:0};origen=null;actual=null;dir=null;$('m').textContent='Desliza el dedo: el corazón va hacia donde lo arrastras';}
reset();
function aCanvas(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height}}
cv.addEventListener('pointerdown',e=>{e.preventDefault();if(S.over||S.won){reset();return}origen=aCanvas(e);actual=origen;dir=null});
cv.addEventListener('pointermove',e=>{
  if(!origen)return;
  actual=aCanvas(e);
  const dx=actual.x-origen.x,dy=actual.y-origen.y,L=Math.hypot(dx,dy);
  dir=L>8?{x:dx/L,y:dy/L,m:Math.min(1,(L-8)/40)}:null;
});
['pointerup','pointercancel','pointerleave'].forEach(ev=>cv.addEventListener(ev,()=>{origen=null;actual=null;dir=null}));
function finish(msg,won){
  S.over=!won;S.won=won;
  const seg=Math.floor(S.t/60);
  if(seg>best){best=seg;REG.set('rich_corazon',seg);$('bs').textContent='BEST '+best+' s'}
  if(won)SFX.win();
  $('m').textContent=msg;
}
function lanzarPatron(){
  const d=Math.min(1,S.t/DURACION);
  const k=S.pat%4;S.pat++;
  if(k===0){
    const n=Math.round(4+d*4);
    for(let i=0;i<n;i++)S.bul.push({x:BX0+8+Math.random()*(BX1-BX0-16),y:BY0-4,vx:0,vy:1.8+Math.random()*1.2+d,r:3});
  }else if(k===1){
    const cx=160,cy=(BY0+BY1)/2,n=12+Math.round(d*6),off=Math.random()*6.28;
    for(let i=0;i<n;i++){const a=off+i*6.28/n;S.bul.push({x:cx,y:cy,vx:Math.cos(a)*(1.3+d*0.6),vy:Math.sin(a)*(1.3+d*0.6),r:3})}
  }else if(k===2){
    for(let i=0;i<3;i++){
      const side=Math.random()<0.5?BX0-4:BX1+4,y=BY0+Math.random()*(BY1-BY0);
      const dx=S.hx-side,dy=S.hy-y,L=Math.hypot(dx,dy)||1,sp=2.2+d*0.8;
      S.bul.push({x:side,y,vx:dx/L*sp,vy:dy/L*sp,r:3});
    }
  }else{
    const hy=BY0+10+Math.random()*(BY1-BY0-20),izq=Math.random()<0.5;
    for(let i=0;i<4;i++){
      const y=BY0+8+Math.random()*(BY1-BY0-16);
      S.bul.push({x:izq?BX0-4:BX1+4,y,vx:(izq?1:-1)*(2+d),vy:0,r:3});
    }
  }
}
function step(){
  if(S.over||S.won)return;
  S.t++;S.f++;
  if(S.inv>0)S.inv--;
  if(dir){const v=1.6*dir.m;S.hx+=dir.x*v;S.hy+=dir.y*v}
  S.hx=Math.max(BX0+6,Math.min(BX1-6,S.hx));
  S.hy=Math.max(BY0+6,Math.min(BY1-6,S.hy));
  const periodo=Math.max(40,70-Math.floor(S.t/600)*6);
  if(S.f%periodo===0)lanzarPatron();
  for(const b of S.bul){b.x+=b.vx;b.y+=b.vy}
  S.bul=S.bul.filter(b=>b.x>BX0-20&&b.x<BX1+20&&b.y>BY0-20&&b.y<BY1+20);
  if(S.inv===0){
    for(const b of S.bul){
      if(Math.hypot(b.x-S.hx,b.y-S.hy)<5+b.r){
        S.hp-=4;S.inv=30;b.dead=1;SFX.hurt();
        if(S.hp<=0){finish('Te quedaste sin alma. Toca para reintentar',0);return}
        break;
      }
    }
  }
  S.bul=S.bul.filter(b=>!b.dead);
  if(S.t>=DURACION){finish('¡Sobreviviste! Toca para jugar de nuevo',1);return}
  $('sc').textContent=Math.max(0,Math.ceil((DURACION-S.t)/60))+' s';
}
function corazon(cx,cy){
  x.beginPath();x.moveTo(cx,cy+5);x.bezierCurveTo(cx-10,cy-1,cx-5,cy-8,cx,cy-3);x.bezierCurveTo(cx+5,cy-8,cx+10,cy-1,cx,cy+5);x.fill();
}
function draw(){
  x.fillStyle='#000';x.fillRect(0,0,W,H);
  x.strokeStyle='#fff';x.lineWidth=2;x.strokeRect(BX0,BY0,BX1-BX0,BY1-BY0);
  x.fillStyle='#fff';
  for(const b of S.bul){x.beginPath();x.arc(b.x,b.y,b.r,0,7);x.fill()}
  if(!(S.inv>0&&Math.floor(S.inv/4)%2===0)){x.fillStyle='#e74c3c';corazon(S.hx,S.hy)}
  x.fillStyle='rgba(255,255,255,.15)';x.fillRect(BX0,190,BX1-BX0,6);
  x.fillStyle='#e74c3c';x.fillRect(BX0,190,(BX1-BX0)*S.hp/20,6);
  if(origen&&actual){
    x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=2;
    x.beginPath();x.moveTo(origen.x,origen.y);x.lineTo(actual.x,actual.y);x.stroke();
    x.beginPath();x.arc(origen.x,origen.y,4,0,7);x.stroke();
  }
}
function frame(){step();draw();requestAnimationFrame(frame)}
frame();
</script>`;
