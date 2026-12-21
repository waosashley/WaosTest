const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:18px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none}button{font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:9px 6px;touch-action:none}button:active{background:rgba(108,92,231,.55)}.r{display:flex;gap:6px;margin-top:10px}.r>*{flex:1}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Hill Climb</div></div><div class="s"><b id="sc">0 m</b><i id="bs">BEST 0 m</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="tl">⟲</button><button id="br">FRENO</button><button id="gas">GAS</button><button id="nt">NITRO</button><button id="tr">⟳</button></div>
<div class="m" id="m">Mantén GAS. Recoge combustible (F) y monedas</div></div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=320,H=200,SEG=260,cv=$('g'),x=cv.getContext('2d');
let best=0;REG.get('rich_hill',v=>{best=+v||0;$('bs').textContent='BEST '+best+' m'});
$('bs').textContent='BEST '+best+' m';
const keys={gas:0,br:0,tl:0,tr:0,nt:0};
function hold(id,k){const b=$(id);const on=e=>{e.preventDefault();keys[k]=1};const off=e=>{e.preventDefault();keys[k]=0};b.addEventListener('pointerdown',on);b.addEventListener('pointerup',off);b.addEventListener('pointerleave',off);b.addEventListener('pointercancel',off)}
hold('gas','gas');hold('br','br');hold('tl','tl');hold('tr','tr');hold('nt','nt');
const ground=px=>140-(Math.sin(px*0.02)*28+Math.sin(px*0.05+1)*12+Math.sin(px*0.13)*4+px*0.04);
let car,over,fuel,nitro,coins,taken;
function reset(){car={px:20,py:ground(20),vx:0,vy:0,a:0,on:1};over=0;fuel=100;nitro=60;coins=0;taken=new Set();$('m').textContent='Mantén GAS. Recoge combustible (F) y monedas';}
reset();
cv.addEventListener('click',()=>{if(over)reset()});
function items(){
  const out=[];const lo=Math.max(0,Math.floor((car.px-W)/SEG)-1),hi=Math.floor((car.px+W)/SEG)+1;
  for(let i=lo;i<=hi;i++){
    out.push({id:'f'+i,x:i*SEG+200,t:'f'});
    for(let k=0;k<5;k++)out.push({id:'c'+i+'_'+k,x:i*SEG+60+k*30,t:'c'});
  }
  return out;
}
function collect(){
  for(const it of items()){
    if(taken.has(it.id)||Math.abs(it.x-car.px)>14||car.py<ground(it.x)-40)continue;
    taken.add(it.id);
    if(it.t==='f'){fuel=Math.min(100,fuel+35);SFX.pickup()}else{coins++;SFX.coin()}
  }
}
function step(){
  if(over)return;
  const slope=(ground(car.px+4)-ground(car.px-4))/8;
  const gasOn=keys.gas&&fuel>0;
  car.vy+=0.4;car.py+=car.vy;
  const g=ground(car.px);
  if(car.py>=g){
    if(!car.on&&car.vy>3&&Math.cos(car.a)<0.2){crash('¡Volcaste! Toca para reintentar');return}
    car.py=g;car.vy=0;car.on=1;car.a=Math.atan(slope);
  }else{
    car.on=0;car.a+=(keys.tr-keys.tl)*0.06;
  }
  if(gasOn)fuel=Math.max(0,fuel-0.1);
  else fuel=Math.max(0,fuel-0.02);
  if(car.on){
    const nitroOn=keys.nt&&nitro>0;
    if(nitroOn){nitro=Math.max(0,nitro-0.6);car.vx+=0.22}
    car.vx+=(gasOn?0.12:0)-(keys.br?0.14:0)-slope*0.25;
    car.vx*=0.985;
  }else car.vx*=0.999;
  car.vx=Math.max(-2,Math.min(4.5,car.vx));
  car.px+=car.vx;
  collect();
  const d=Math.max(0,Math.floor((car.px-20)/10))+coins*5;
  $('sc').textContent=d+' m · '+coins+' 🪙';
  if(fuel<=0&&car.on&&Math.abs(car.vx)<0.05){crash('Sin gasolina. Toca para reintentar')}
}
function crash(msg){
  over=1;SFX.hurt();
  const d=Math.max(0,Math.floor((car.px-20)/10))+coins*5;
  if(d>best){best=d;REG.set('rich_hill',d);$('bs').textContent='BEST '+best+' m'}
  $('m').textContent=msg;
}
function draw(){
  const oy=110-car.py,cam=car.px-80;
  x.fillStyle='#1b1f3b';x.fillRect(0,0,W,H);
  x.fillStyle='#2c3260';x.beginPath();x.moveTo(0,H);
  for(let sx=0;sx<=W;sx+=4)x.lineTo(sx,ground(cam*0.5+sx*0.5)+oy*0.5-40);
  x.lineTo(W,H);x.closePath();x.fill();
  x.fillStyle='#4a7c3f';x.beginPath();x.moveTo(0,H);
  for(let sx=0;sx<=W;sx+=4)x.lineTo(sx,ground(cam+sx)+oy);
  x.lineTo(W,H);x.closePath();x.fill();
  for(const it of items()){
    if(taken.has(it.id))continue;
    const sx=it.x-cam;if(sx<-16||sx>W+16)continue;
    const sy=ground(it.x)+oy-12;
    if(it.t==='f'){x.fillStyle='#fdcb6e';x.fillRect(sx-6,sy-6,12,12);x.fillStyle='#2d3436';x.font='bold 9px Arial';x.fillText('F',sx-3,sy+3)}
    else{x.fillStyle='#ffd700';x.beginPath();x.arc(sx,sy,4,0,7);x.fill()}
  }
  x.save();x.translate(80,110);x.rotate(car.a);
  x.fillStyle='#e17055';x.fillRect(-14,-10,28,8);
  x.fillStyle='#fab1a0';x.fillRect(-8,-16,14,7);
  x.fillStyle='#222';[-9,9].forEach(wx=>{x.beginPath();x.arc(wx,0,5,0,7);x.fill()});
  x.restore();
  x.fillStyle='rgba(255,255,255,.15)';x.fillRect(8,8,80,6);
  x.fillStyle=fuel>25?'#55efc4':'#ff7675';x.fillRect(8,8,80*fuel/100,6);
  x.fillStyle='rgba(255,255,255,.15)';x.fillRect(8,18,80,6);
  x.fillStyle='#74b9ff';x.fillRect(8,18,80*nitro/60,6);
}
function frame(){step();draw();requestAnimationFrame(frame)}
frame();
</script>`;
