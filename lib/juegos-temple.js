const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:18px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none}button{font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:9px 4px;touch-action:none}button:active{background:rgba(108,92,231,.55)}.r{display:flex;gap:6px;margin-top:10px}.r>*{flex:1}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Temple Run</div></div><div class="s"><b id="sc">0 m</b><i id="bs">BEST 0 m</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="l">◀</button><button id="j">SALTAR</button><button id="sl">DESLIZAR</button><button id="rr">▶</button></div>
<div class="m" id="m">Desliza o usa los botones para esquivar</div></div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=320,H=200,HOR=60,cv=$('g'),x=cv.getContext('2d');
let best=0;REG.get('rich_temple',v=>{best=+v||0;$('bs').textContent='BEST '+best+' m'});
$('bs').textContent='BEST '+best+' m';
const G=0.0055,JV=0.09,SLIDE=32;
let st,flash=0;
function reset(){st={lane:0,lx:0,jy:0,jv:0,sl:0,dist:0,coins:0,shield:0,objs:[],acc:0,t:0,dead:0,nextZ:1.15};$('m').textContent='Desliza o usa los botones para esquivar';}
reset();
function sc(z){return 1/(0.2+z)}
function gy(z){return HOR+sc(z)*24}
function lx(lane,z){return 160+lane*sc(z)*30}
function spawnRow(){
  const r=Math.random();
  const z=st.nextZ;
  const add=(o)=>st.objs.push(Object.assign({z:z,hit:0},o));
  if(r<0.35){
    const free=(Math.random()*3|0)-1;
    [-1,0,1].forEach(l=>{if(l!==free)add({kind:'block',lane:l})});
  }else if(r<0.6){
    const n=Math.random()<0.5?1:2;
    const pick=[-1,0,1].sort(()=>Math.random()-0.5).slice(0,n);
    pick.forEach(l=>add({kind:'low',lane:l}));
  }else if(r<0.78){
    add({kind:'over',lane:-2});
  }else{
    const l=(Math.random()*3|0)-1;
    for(let k=0;k<5;k++)st.objs.push({kind:'coin',lane:l,z:z+k*0.09,hit:0});
    if(Math.random()<0.15)add({kind:'shield',lane:(Math.random()*3|0)-1});
  }
}
function crash(msg){
  if(st.shield>0&&msg!=='over'){st.shield=0;flash=8;SFX.hit();$('m').textContent='¡Escudo usado!';return}
  st.dead=1;flash=20;SFX.hurt();
  const d=Math.floor(st.dist*100)+st.coins*10;
  if(d>best){best=d;REG.set('rich_temple',d);$('bs').textContent='BEST '+best+' m'}
  $('m').textContent='¡Te atraparon! Toca la pantalla para reintentar';
}
function step(){
  if(st.dead)return;
  const spd=0.009+Math.min(0.009,st.t*0.000003);
  st.t++;st.dist+=spd;st.acc+=spd;
  if(st.acc>=0.32){st.acc=0;spawnRow()}
  st.lx+=(st.lane-st.lx)*0.25;
  if(st.jy>0||st.jv!==0){st.jy+=st.jv;st.jv-=G;if(st.jy<=0){st.jy=0;st.jv=0}}
  if(st.sl>0)st.sl--;
  for(const o of st.objs){
    o.z-=spd;
    if(!o.hit&&o.z<=0.04&&o.z>-0.03){
      o.hit=1;
      const onLane=o.lane===-2||o.lane===st.lane;
      if(o.kind==='coin'){if(onLane&&st.jy<0.3){st.coins++;SFX.coin()}}
      else if(o.kind==='shield'){if(onLane){st.shield=1;SFX.pickup();$('m').textContent='Escudo activado'}}
      else if(o.kind==='block'){if(onLane){crash('block');return}}
      else if(o.kind==='low'){if(onLane&&st.jy<0.25){crash('low');return}}
      else if(o.kind==='over'){if(st.sl<=0){crash('over');return}}
    }
  }
  st.objs=st.objs.filter(o=>o.z>-0.1);
  $('sc').textContent=Math.floor(st.dist*100)+' m · '+st.coins+' 🪙';
}
function jump(){if(!st.dead&&st.jy===0){st.jv=JV;st.jy=0.0001;SFX.jump()}}
function slide(){if(!st.dead&&st.sl===0&&st.jy===0)st.sl=SLIDE}
function move(d){if(st.dead)return;st.lane=Math.max(-1,Math.min(1,st.lane+d))}
['l','rr','j','sl'].forEach(id=>$(id).addEventListener('pointerdown',e=>{e.preventDefault();if(st.dead)return;({l:()=>move(-1),rr:()=>move(1),j:jump,sl:slide})[id]()}));
let sx0=0,sy0=0;
cv.addEventListener('pointerdown',e=>{sx0=e.clientX;sy0=e.clientY;if(st.dead)reset()});
cv.addEventListener('pointerup',e=>{
  const dx=e.clientX-sx0,dy=e.clientY-sy0;
  if(Math.abs(dx)>Math.abs(dy)){if(Math.abs(dx)>25)move(dx<0?-1:1)}
  else if(dy<-25)jump();else if(dy>25)slide();
});
function draw(){
  x.fillStyle='#1b1f3b';x.fillRect(0,0,W,HOR);
  x.fillStyle='#3a6b8c';x.fillRect(0,HOR,W,H-HOR);
  x.fillStyle='#8b6b4a';x.beginPath();x.moveTo(160-sc(0)*30*1.6,gy(0));x.lineTo(160+sc(0)*30*1.6,gy(0));x.lineTo(160+sc(1.2)*30*1.6,gy(1.2));x.lineTo(160-sc(1.2)*30*1.6,gy(1.2));x.closePath();x.fill();
  x.strokeStyle='rgba(255,255,255,.25)';x.lineWidth=1;
  [-0.5,0.5].forEach(l=>{x.beginPath();x.moveTo(lx(l,0),gy(0));x.lineTo(lx(l,1.2),gy(1.2));x.stroke()});
  x.strokeStyle='rgba(255,255,255,.18)';
  for(let z=0;z<1.2;z+=0.15){const zz=z-(st.dist%0.15);if(zz<0)continue;x.beginPath();x.moveTo(0,gy(zz));x.lineTo(W,gy(zz));x.stroke()}
  const objs=st.objs.slice().sort((a,b)=>b.z-a.z);
  for(const o of objs){
    if(o.z>1.2||o.z<0)continue;
    if(o.kind==='coin'&&o.hit&&o.z<0.04)continue;
    const s=sc(o.z),y=gy(o.z);
    if(o.kind==='coin'){x.fillStyle='#ffd700';x.beginPath();x.arc(lx(o.lane,o.z),y-s*10,s*4,0,7);x.fill();continue}
    if(o.kind==='shield'){x.fillStyle='#74b9ff';x.beginPath();x.arc(lx(o.lane,o.z),y-s*12,s*6,0,7);x.fill();continue}
    if(o.kind==='block'){x.fillStyle='#e17055';x.fillRect(lx(o.lane,o.z)-s*12,y-s*28,s*24,s*28);continue}
    if(o.kind==='low'){x.fillStyle='#fdcb6e';x.fillRect(lx(o.lane,o.z)-s*13,y-s*9,s*26,s*6);continue}
    if(o.kind==='over'){x.fillStyle='#fdcb6e';x.fillRect(lx(-1,o.z)-s*14,y-s*40,lx(1,o.z)-lx(-1,o.z)+s*28,s*8);x.fillStyle='#636e72';x.fillRect(lx(-1,o.z)-s*14,y-s*40,s*3,s*40);x.fillRect(lx(1,o.z)+s*11,y-s*40,s*3,s*40)}
  }
  const px=160+st.lx*150,base=gy(0)-st.jy*60;
  if(flash>0){flash--;x.fillStyle='rgba(255,0,0,.25)';x.fillRect(0,0,W,H)}
  x.fillStyle='#fd79a8';
  if(st.sl>0){x.fillRect(px-12,base-12,24,12)}
  else{x.fillRect(px-9,base-30,18,26);x.fillStyle='#ffeaa7';x.beginPath();x.arc(px,base-36,7,0,7);x.fill()}
  if(st.shield){x.strokeStyle='#74b9ff';x.lineWidth=2;x.beginPath();x.arc(px,base-20,26,0,7);x.stroke()}
}
function frame(){step();draw();requestAnimationFrame(frame)}
frame();
</script>`;
