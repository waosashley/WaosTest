const SONIDO = require('./juegos-sonido');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:18px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none}button{font:inherit;font-size:11px;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:9px 2px;touch-action:none}button:active{background:rgba(108,92,231,.55)}.r{display:flex;gap:5px;margin-top:10px}.r>*{flex:1}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Solicitud de Empleo</div></div><div class="s"><b id="sc">0 pts</b><i id="bs">BEST 0</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="l">◀</button><button id="rr">▶</button><button id="j">SALTAR / PARRY</button><button id="d">DASH</button><button id="f">CV</button></div>
<div class="m" id="m">Parry: salta justo al tocar una pala. Las rosadas dan vida</div></div></div></div>
<script>
${SONIDO}
const $=i=>document.getElementById(i);
const W=320,H=200,GY=170,cv=$('g'),x=cv.getContext('2d');
let best=0;try{best=+localStorage.getItem('rich_empleo')||0}catch(e){}
$('bs').textContent='BEST '+best;
const keys={l:0,r:0,j:0,d:0,f:0};
function hold(id,k){const b=$(id);const on=e=>{e.preventDefault();keys[k]=1};const off=e=>{e.preventDefault();keys[k]=0};b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off)}
hold('l','l');hold('rr','r');hold('j','j');hold('d','d');hold('f','f');
let S;
function reset(){
  S={px:70,py:GY,vy:0,on:1,hp:3,inv:0,cool:0,dashT:0,dashCD:0,dashDir:1,ghost:[],squash:0,ring:0,frame:0,parries:0,dmg:0,bullets:[],eb:[],pinkT:240,over:0,won:0,
    boss:{x:360,y:95,w:80,h:104,hp:40,max:40,t:0,state:'enter',tx:240,cd:90,flash:0}};
  $('m').textContent='Parry: salta justo al tocar una pala. Las rosadas dan vida';
}
reset();
cv.addEventListener('click',()=>{if(S.over||S.won)reset()});
function hit(a,b){return Math.abs(a.x-b.x)<(a.w+b.w)/2&&Math.abs(a.y-b.y)<(a.h+b.h)/2}
function finish(msg,won){
  S.over=!won;S.won=won;
  const pts=S.parries*100+S.dmg*20+(won?500:0);
  if(pts>best){best=pts;try{localStorage.setItem('rich_empleo',pts)}catch(e){}$('bs').textContent='BEST '+best}
  $('m').textContent=msg;
}
function hurt(){
  if(S.inv>0||S.dashT>0)return;
  S.hp--;S.inv=75;SFX.hurt();
  if(S.hp<=0)finish('Te rechazaron. Toca para reintentar',0);
}
function tryParry(){
  const py=S.py-14;
  const p=S.eb.find(q=>q.p&&!q.dead&&Math.abs(q.x-S.px)<=26&&Math.abs(q.y-py)<=30);
  if(!p)return;
  p.dead=1;S.vy=-8;S.on=0;S.ring=12;S.parries++;
  if(p.k==='rosa'){S.hp=Math.min(5,S.hp+1);$('m').textContent='¡PARRY! +1 vida';SFX.pink()}
  else{$('m').textContent='¡PARRY!';SFX.parry()}
}
function bossStep(){
  const b=S.boss;b.t++;
  b.flash=Math.max(0,b.flash-1);
  if(b.state==='enter'){b.x+=(240-b.x)*0.08;if(Math.abs(b.x-240)<1){b.x=240;b.state='idle'}}
  else if(b.state==='idle'){
    b.cd--;
    if(b.cd<=0){
      const enraged=b.hp<b.max/2;
      const r=Math.random();
      if(r<0.4){
        for(let i=0;i<3;i++)S.eb.push({k:'pala',x:b.x-44,y:b.y-10,vx:-2.6-i*0.4,vy:-5.5+i*1.4,g:0.22,w:14,h:14,p:1});
      }else if(r<0.75){
        S.eb.push({k:'pala',x:b.x-44,y:Math.random()<0.5?150:118,vx:enraged?-5:-4,vy:0,g:0,w:16,h:12,p:1});
      }else{
        b.state='charge';b.tx=Math.max(50,S.px+10);
      }
      b.cd=enraged?55:85;
    }
  }
  else if(b.state==='charge'){
    b.x+=(b.tx-b.x)*0.12;
    if(Math.abs(b.x-b.tx)<3){
      if(b.tx<200){b.tx=240;}
      else{b.state='idle'}
    }
  }
  if(b.state==='idle'&&Math.abs(b.x-240)>1)b.x+=(240-b.x)*0.1;
  b.y=95+Math.sin(b.t*0.05)*4;
}
function step(){
  if(S.over||S.won)return;
  S.frame++;
  if(S.dashCD>0)S.dashCD--;
  if(S.dashT>0){
    S.px=Math.max(20,Math.min(250,S.px+S.dashDir*7));
    S.dashT--;
    S.ghost.push({x:S.px,y:S.py});if(S.ghost.length>4)S.ghost.shift();
  }else{
    S.ghost=[];
    if(keys.d&&S.dashCD===0){S.dashT=12;S.dashCD=40;S.dashDir=keys.l?-1:1;keys.d=0}
    if(keys.l)S.px=Math.max(20,S.px-1.8);
    if(keys.r)S.px=Math.min(250,S.px+1.8);
  }
  if(keys.j){
    keys.j=0;
    if(S.on){S.vy=-8;S.on=0;SFX.jump()}
    else tryParry();
  }
  const wasOn=S.on;
  S.vy+=0.42;S.py+=S.vy;
  if(S.py>=GY){
    if(!wasOn&&S.vy>0)S.squash=6;
    S.py=GY;S.vy=0;S.on=1;
  }else S.on=0;
  if(S.squash>0)S.squash--;
  if(S.ring>0)S.ring--;
  if(S.inv>0)S.inv--;
  if(S.cool>0)S.cool--;
  if(keys.f&&S.cool===0){S.bullets.push({x:S.px+14,y:S.py-16,vx:6,w:8,h:4});S.cool=14;keys.f=0;SFX.shot()}
  for(const b of S.bullets)b.x+=b.vx;
  S.bullets=S.bullets.filter(b=>b.x<W+10);
  const bs=S.boss;
  if(bs&&bs.hp>0){
    for(const b of S.bullets){
      if(hit(b,bs)){bs.hp--;bs.flash=4;S.dmg++;b.x=W+99;SFX.hit();if(bs.hp<=0){SFX.win();finish('¡CONTRATADO! Eres el nuevo empleado',1);return}}
    }
  }
  S.pinkT--;
  if(S.pinkT<=0){S.eb.push({k:'rosa',x:W+10,y:120+Math.random()*30,baseY:0,vx:-1.4,vy:0,g:0,w:12,h:12,p:1,t:0});S.pinkT=420}
  for(const p of S.eb){
    p.x+=p.vx;
    if(p.k==='rosa'){p.t++;p.y=p.y+Math.sin(p.t*0.06)*0.6}
    else{p.vy+=p.g;p.y+=p.vy}
  }
  const me={x:S.px,y:S.py-14,w:16,h:28};
  for(const p of S.eb){
    if(p.dead)continue;
    if(p.k!=='rosa'&&hit(me,p)){hurt();p.dead=1}
  }
  S.eb=S.eb.filter(p=>!p.dead&&p.x>-20&&p.y<H+20);
  bossStep();
  if(bs&&bs.state==='charge'&&hit(me,{x:bs.x,y:bs.y,w:bs.w,h:bs.h}))hurt();
  if(bs&&bs.hp<=0)return;
  $('sc').textContent=(S.parries*100+S.dmg*20)+' pts · '+S.hp+' vidas';
}
function drawBoss(){
  const b=S.boss;
  x.save();
  x.translate(b.x,b.y);
  x.fillStyle=b.flash>0?'#ffcccc':'#fdfdfd';
  x.fillRect(-40,-52,80,104);
  x.strokeStyle='#2d3436';x.lineWidth=2;x.strokeRect(-40,-52,80,104);
  x.fillStyle='#0c2461';x.fillRect(-40,-52,80,14);
  x.fillStyle='#fff';x.font='bold 7px Arial';x.fillText('SOLICITUD',-24,-42);x.fillText('DE EMPLEO',-27,-33);
  x.fillStyle='#ffeaa7';x.beginPath();x.arc(0,-12,14,0,7);x.fill();x.strokeStyle='#2d3436';x.stroke();
  x.fillStyle='#2d3436';x.beginPath();x.arc(-5,-15,2,0,7);x.arc(5,-15,2,0,7);x.fill();
  x.beginPath();x.arc(0,-8,6,0.1,Math.PI-0.1);x.stroke();
  x.fillStyle='#636e72';for(let i=0;i<4;i++)x.fillRect(-28,4+i*10,56,2);
  x.fillStyle='#d63031';x.fillRect(-4,-2,8,16);
  x.strokeStyle='#2d3436';x.lineWidth=5;x.beginPath();x.moveTo(-40,-6);x.lineTo(-54,-10);x.stroke();
  x.fillStyle='#8b5e3c';x.fillRect(-64,-14,3,16);
  x.fillStyle='#b2bec3';x.beginPath();x.moveTo(-70,-16);x.lineTo(-58,-16);x.lineTo(-60,0);x.lineTo(-68,0);x.closePath();x.fill();
  x.restore();
  x.fillStyle='rgba(255,255,255,.2)';x.fillRect(60,8,200,6);
  x.fillStyle='#e17055';x.fillRect(60,8,200*b.hp/b.max,6);
}
function drawPlayer(){
  if(S.inv>0&&Math.floor(S.inv/4)%2===0)return;
  const px=S.px,py=S.py;
  for(let i=0;i<S.ghost.length;i++){x.globalAlpha=0.1+i*0.08;x.fillStyle='#74b9ff';x.fillRect(S.ghost[i].x-8,S.ghost[i].y-28,16,28)}
  x.globalAlpha=1;
  const sw=S.squash>0?1.3:1,sh=S.squash>0?0.7:1;
  x.save();x.translate(px,py);x.scale(sw,sh);
  x.fillStyle='#0984e3';x.fillRect(-7,-20,14,12);
  x.fillStyle='#ffeaa7';x.beginPath();x.arc(0,-26,6,0,7);x.fill();
  x.fillStyle='#2d3436';
  if(!S.on){
    const up=S.vy<0;
    x.fillRect(-6,-8,5,up?4:8);x.fillRect(1,-8,5,up?8:4);
    x.fillStyle='#fff';x.fillRect(4,up?-22:-14,10,3);
  }else if(S.dashT>0){
    x.fillRect(-6,-8,5,8);x.fillRect(1,-8,5,8);
    x.fillStyle='#fff';x.fillRect(4,-18,10,3);
  }else{
    const off=Math.sin(S.frame*0.5)*3;
    x.fillRect(-5,-8+off,4,8);x.fillRect(1,-8-off,4,8);
    x.fillStyle='#fff';x.fillRect(4,-18,10,3);
  }
  x.restore();
  if(S.ring>0){x.strokeStyle='#ffeaa7';x.lineWidth=2;x.beginPath();x.arc(px,py-14,10+(12-S.ring)*2,0,7);x.stroke()}
}
function draw(){
  x.fillStyle='#1b1f3b';x.fillRect(0,0,W,H);
  x.fillStyle='#2c3260';
  for(let i=0;i<6;i++)x.fillRect(i*60-(S.frame*0.4)%60,120,40,50);
  x.fillStyle='#3d4a2b';x.fillRect(0,GY,W,H-GY);
  x.fillStyle='#636e72';const o=(S.frame*1.5)%20;
  for(let sx=-o;sx<W;sx+=20)x.fillRect(sx,GY+6,10,2);
  drawBoss();
  for(const p of S.eb){
    if(p.k==='pala'){x.fillStyle='#8b5e3c';x.fillRect(p.x-1,p.y-2,10,3);x.fillStyle='#b2bec3';x.beginPath();x.arc(p.x-2,p.y,5,0,7);x.fill()}
    else{x.fillStyle='#fd79a8';x.beginPath();x.arc(p.x,p.y,7,0,7);x.fill();x.fillStyle='#fff';x.fillRect(p.x-4,p.y-4,3,3)}
  }
  x.fillStyle='#fff';for(const b of S.bullets)x.fillRect(b.x,b.y-1,8,3);
  drawPlayer();
  x.fillStyle='#ff7675';for(let i=0;i<S.hp;i++)x.fillRect(8+i*12,8,9,9);
  x.fillStyle='rgba(255,255,255,.15)';x.fillRect(8,22,60,4);
  x.fillStyle='#74b9ff';x.fillRect(8,22,60*(1-S.dashCD/40),4);
}
function frame(){step();draw();requestAnimationFrame(frame)}
frame();
</script>`;
