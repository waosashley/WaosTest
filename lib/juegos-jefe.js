module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:18px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none}button{font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:9px 4px;touch-action:none}button:active{background:rgba(108,92,231,.55)}.r{display:flex;gap:6px;margin-top:10px}.r>*{flex:1}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Solicitud de Empleo</div></div><div class="s"><b id="sc">0 pts</b><i id="bs">BEST 0</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="l">◀</button><button id="rr">▶</button><button id="j">SALTAR</button><button id="f">ENVIAR CV</button></div>
<div class="m" id="m">Llega a la entrevista final sin que te rechacen</div></div></div></div>
<script>
const $=i=>document.getElementById(i);
const W=320,H=200,GY=170,cv=$('g'),x=cv.getContext('2d');
let best=0;try{best=+localStorage.getItem('rich_empleo')||0}catch(e){}
$('bs').textContent='BEST '+best;
const keys={l:0,r:0,j:0,f:0};
function hold(id,k){const b=$(id);const on=e=>{e.preventDefault();keys[k]=1};const off=e=>{e.preventDefault();keys[k]=0};b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off)}
hold('l','l');hold('rr','r');hold('j','j');hold('f','f');
let S;
function reset(){S={px:60,py:GY,vy:0,on:1,hp:3,inv:0,cool:0,dist:0,kills:0,bullets:[],enemies:[],eb:[],boss:null,ct:0,jumpHeld:0,over:0,won:0,et:0};$('m').textContent='Llega a la entrevista final sin que te rechacen';}
reset();
cv.addEventListener('click',()=>{if(S.over||S.won)reset()});
function hurt(){if(S.inv>0)return;S.hp--;S.inv=90;if(S.hp<=0){finish('Te rechazaron. Toca para reintentar',0)}}
function finish(msg,won){
  S.over=!won;S.won=won;
  const pts=Math.floor(S.dist/10)+S.kills*50+(won?500:0);
  if(pts>best){best=pts;try{localStorage.setItem('rich_empleo',pts)}catch(e){}$('bs').textContent='BEST '+best}
  $('m').textContent=msg;
}
function hit(a,b){return Math.abs(a.x-b.x)<(a.w+b.w)/2&&Math.abs(a.y-b.y)<(a.h+b.h)/2}
function spawnEnemy(){
  if(Math.random()<0.5)S.enemies.push({k:'walker',x:W+20,y:GY,w:16,h:26,vx:-1.2,hp:1});
  else S.enemies.push({k:'flyer',x:W+20,y:96+Math.random()*30,w:22,h:14,vx:-1.6,hp:1,t:Math.random()*100,sh:0});
}
function spawnBoss(){S.boss={x:270,y:90,w:40,h:44,hp:30,max:30,t:0,mode:'idle',vx:0,tx:270};$('m').textContent='¡ENTREVISTA FINAL! Dispara a la reclutadora'}
function bossStep(){
  const b=S.boss;b.t++;
  const enraged=b.hp<b.max/2;
  const cycle=enraged?70:100;
  if(b.mode==='dash'){
    b.x+=(b.tx-b.x)*0.2;
    if(Math.abs(b.x-b.tx)<2){if(b.tx<200)b.tx=270;else b.mode='idle';}
  }
  if(b.mode==='idle'&&b.t%cycle===0){
    const r=Math.random();
    if(r<0.5){
      for(let i=0;i<3;i++)S.eb.push({k:'cv',x:b.x-10,y:b.y,vx:-2.2-i*0.6,vy:-5-i*0.8,g:0.2,w:10,h:8,ground:1});
    }else if(r<0.8){
      b.mode='dash';b.tx=120;
    }else{
      S.eb.push({k:'letter',x:b.x-10,y:GY-6,vx:-3.4,vy:0,g:0,w:14,h:8,ground:0});
    }
  }
  b.y=90+Math.sin(b.t*0.05)*6;
  if(b.mode==='idle')b.x+=(270-b.x)*0.05;
}
function step(){
  if(S.over||S.won)return;
  S.et++;
  const boss=S.boss;
  const speed=boss?0.2:1.2;
  S.dist+=speed;
  if(!boss&&S.dist>=2400&&S.enemies.length===0)spawnBoss();
  if(!boss&&Math.random()<0.012)spawnEnemy();
  if(S.inv>0)S.inv--;
  if(keys.l)S.px=Math.max(20,S.px-1.8);
  if(keys.r)S.px=Math.min(200,S.px+1.8);
  if(keys.j&&S.on){S.vy=-7.5;S.on=0;keys.j=0}
  S.vy+=0.45;S.py=S.py+S.vy;
  if(S.py>=GY){S.py=GY;S.vy=0;S.on=1}
  if(S.cool>0)S.cool--;
  if(keys.f&&S.cool<=0){S.bullets.push({x:S.px+10,y:S.py-16,vx:6,w:8,h:4});S.cool=14;keys.f=0}
  for(const b of S.bullets)b.x+=b.vx;
  S.bullets=S.bullets.filter(b=>b.x<W+10);
  for(const e of S.enemies){
    e.x+=e.vx;
    if(e.k==='flyer'){e.t++;e.y=100+Math.sin(e.t*0.05)*14;if(e.t%110===0)S.eb.push({k:'resume',x:e.x,y:e.y,vx:-3,vy:0,g:0,w:8,h:6,ground:0})}
  }
  S.enemies=S.enemies.filter(e=>e.x>-30);
  for(const e of S.enemies){
    for(const b of S.bullets){
      if(e.hp>0&&hit(b,e)){e.hp=0;b.x=W+99;S.kills++}
    }
  }
  S.enemies=S.enemies.filter(e=>e.hp>0);
  const me={x:S.px,y:S.py-14,w:16,h:28};
  for(const e of S.enemies){if(hit(me,e)){hurt();e.hp=0}}
  S.enemies=S.enemies.filter(e=>e.hp>0);
  for(const p of S.eb){
    p.x+=p.vx;p.vy+=p.g;p.y+=p.vy;
    if(p.ground&&p.y>=GY-p.h/2){p.y=GY-p.h/2;p.vy=0;p.vx*=0.6;p.ground=0}
    if(hit(me,p)){hurt();p.dead=1}
  }
  S.eb=S.eb.filter(p=>!p.dead&&p.x>-20&&p.y<H+20);
  if(boss){
    bossStep();
    const bb=S.boss;
    for(const b of S.bullets){if(hit(b,bb)&&b.x<W+90){bb.hp--;b.x=W+99;if(bb.hp<=0){finish('¡CONTRATADO! Eres el nuevo empleado',1);return}}}
    if(hit(me,bb))hurt();
  }
  $('sc').textContent=Math.floor(S.dist/10)+' pts';
}
function drawPlayer(){
  const flash=S.inv>0&&Math.floor(S.inv/4)%2===0;
  if(flash)return;
  const px=S.px,py=S.py;
  x.fillStyle='#2d3436';x.fillRect(px-7,py-22,14,14);
  x.fillStyle='#0984e3';x.fillRect(px-8,py-8,16,8);
  x.fillStyle='#ffeaa7';x.beginPath();x.arc(px,py-28,6,0,7);x.fill();
  x.fillStyle='#636e72';x.fillRect(px+8,py-18,10,4);
  x.fillStyle='#fff';x.fillRect(px+8,py-24,6,8);
}
function drawBoss(){
  const b=S.boss;if(!b)return;
  x.fillStyle='#2d3436';x.fillRect(b.x-14,b.y-4,28,26);
  x.fillStyle='#b2bec3';x.beginPath();x.arc(b.x,b.y-12,10,0,7);x.fill();
  x.fillStyle='#d63031';x.fillRect(b.x-2,b.y-2,4,14);
  x.fillStyle='#8b5e3c';x.fillRect(b.x+12,b.y+6,14,12);
  x.fillStyle='rgba(255,255,255,.2)';x.fillRect(90,8,140,6);
  x.fillStyle='#e17055';x.fillRect(90,8,140*b.hp/b.max,6);
  x.fillStyle='#fff';x.font='9px Arial';x.fillText('RECLUTADORA',95,22);
}
function draw(){
  x.fillStyle='#1b1f3b';x.fillRect(0,0,W,H);
  const off=(S.dist*0.5)%60;
  x.fillStyle='#2c3260';
  for(let i=-1;i<7;i++){const bx=i*60-off;x.fillRect(bx,120+(i%3)*8,40,50)}
  x.fillStyle='#3d4a2b';x.fillRect(0,GY,W,H-GY);
  x.fillStyle='#636e72';const o2=(S.dist*1.2)%20;
  for(let sx=-o2;sx<W;sx+=20)x.fillRect(sx,GY+6,10,2);
  for(const e of S.enemies){
    if(e.k==='walker'){x.fillStyle='#fdcb6e';x.fillRect(e.x-7,e.y-22,14,22);x.fillStyle='#ffeaa7';x.beginPath();x.arc(e.x,e.y-28,6,0,7);x.fill()}
    else{x.fillStyle='#a29bfe';x.fillRect(e.x-11,e.y-7,22,14);x.fillStyle='#fff';x.fillRect(e.x-4,e.y-3,8,4)}
  }
  x.fillStyle='#fff';
  for(const b of S.bullets){x.fillRect(b.x,b.y-1,8,3)}
  for(const p of S.eb){
    if(p.k==='cv'){x.fillStyle='#fff';x.fillRect(p.x-5,p.y-4,10,8)}
    else if(p.k==='letter'){x.fillStyle='#ffeaa7';x.fillRect(p.x-7,p.y-4,14,8)}
    else{x.fillStyle='#ff7675';x.fillRect(p.x-4,p.y-3,8,6)}
  }
  drawBoss();
  drawPlayer();
  x.fillStyle='#ff7675';for(let i=0;i<S.hp;i++){x.fillRect(8+i*14,8,10,10)}
}
function frame(){step();draw();requestAnimationFrame(frame)}
frame();
</script>`;
