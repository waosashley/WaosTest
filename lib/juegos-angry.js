const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:none}.w{width:100vw;min-height:100vh;margin:0;padding:0}.c{background:transparent;border:0;border-radius:0;padding:6px;min-height:100vh;display:flex;flex-direction:column}.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.k{font-size:10px;letter-spacing:2px;color:#ffd166}.t{font-weight:bold;font-size:16px}.s{text-align:right;font-size:12px}.cv{width:100%;height:auto;max-height:70vh;object-fit:contain;display:block;background:#8ecbff;border-radius:10px;margin:auto 0}.r{display:flex;gap:6px;margin-top:8px}button{background:#ffd166;color:#222;border:0;border-radius:10px;padding:8px;font-size:14px;font-weight:bold;flex:1}.m{margin-top:6px;font-size:12px;color:#ccc;text-align:center}.lv{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px}.lv button{padding:10px 0;font-size:14px}.lv button:disabled{background:#444;color:#888}.st{font-size:10px;color:#ffd166;display:block}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Pájaros Furiosos</div></div><div class="s">Nivel <b id="nv">1</b><br>Pájaros <b id="pj">0</b> · Pts <b id="sc">0</b></div></div>
<canvas id="g" class="cv" width="320" height="200"></canvas>
<div class="r"><button id="niv">Niveles</button><button id="rei">Reiniciar</button></div>
<div id="lvs" class="lv"></div>
<div class="m" id="m">Arrastra el pájaro hacia atrás y suelta para lanzar</div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=320,H=200,GY=180,SX=50,SY=150,cv=$('g'),x=cv.getContext('2d');
function torre(px,n,t){const r=[];for(let i=0;i<n;i++)r.push([px,GY-i*12,16,12,t]);return r}
function topeY(px,n){return GY-n*12}
const NIV=[
 {b:3,p:[[235,GY-6]],bl:[[222,GY,8,30,'w'],[246,GY,8,30,'w'],[222,GY-30,32,8,'w']]},
 {b:3,p:[[198,topeY(190,3)-6],[258,topeY(250,3)-6]],bl:[...torre(190,3,'w'),...torre(250,3,'w')]},
 {b:3,p:[[208,topeY(200,4)-6],[268,topeY(260,4)-6],[230,GY-6]],bl:[...torre(200,4,'w'),...torre(260,4,'w')]},
 {b:4,p:[[188,topeY(180,4)-6],[238,topeY(230,4)-6],[288,topeY(280,4)-6]],bl:[...torre(180,4,'s'),...torre(230,4,'s'),...torre(280,4,'s')]},
 {b:4,p:[[198,topeY(190,5)-6],[258,topeY(250,3)-6],[222,GY-6]],bl:[...torre(190,5,'w'),...torre(250,3,'s')]},
 {b:4,p:[[188,topeY(180,4)-6],[228,topeY(220,4)-6],[268,topeY(260,4)-6]],bl:[...torre(180,4,'w'),...torre(220,4,'w'),...torre(260,4,'w')]},
 {b:4,p:[[199,GY-6],[258,topeY(250,6)-6]],bl:[[186,GY,6,30,'s'],[206,GY,6,30,'s'],[186,GY-30,26,6,'s'],...torre(250,6,'w')]},
 {b:5,p:[[188,topeY(180,5)-6],[238,topeY(230,4)-6],[288,topeY(280,5)-6],[213,GY-6]],bl:[...torre(180,5,'s'),...torre(230,4,'w'),...torre(280,5,'s')]},
 {b:5,p:[[198,topeY(190,6)-6],[258,topeY(250,6)-6],[228,GY-6],[283,GY-6]],bl:[...torre(190,6,'s'),...torre(250,6,'s')]},
 {b:5,p:[[178,topeY(170,5)-6],[218,topeY(210,6)-6],[258,topeY(250,5)-6],[298,GY-6],[238,GY-6]],bl:[...torre(170,5,'w'),...torre(210,6,'s'),...torre(250,5,'w')]}
];
let stars=[0,0,0,0,0,0,0,0,0,0],desbloq=1,nivel=0,bx,by,bvx,bvy,vuelo=0,birds,bloques,cerdos,pts,estado,quieto,pull=null,arrastrando=0,tv=null;
REG.get('rich_angry_stars',v=>{if(Array.isArray(v))stars=v});
REG.get('rich_angry_desbloq',v=>{desbloq=+v||1});
function pintarMenu(){const cont=$('lvs');cont.innerHTML='';for(let i=0;i<NIV.length;i++){const b=document.createElement('button');b.textContent=(i+1)+(stars[i]?' ★'+stars[i]:'');b.disabled=i+1>desbloq;b.onclick=()=>{cargar(i);cont.innerHTML=''};cont.appendChild(b)}}
function cargar(i){nivel=i;const N=NIV[i];$('nv').textContent=i+1;birds=N.b;pts=0;estado='listo';quieto=0;vuelo=0;
  bloques=N.bl.map(a=>({x:a[0],y:a[1]-a[3],w:a[2],h:a[3],t:a[4],hp:a[4]==='s'?4:2,vy:0,muerto:0}));
  cerdos=N.p.map(a=>({x:a[0],y:a[1],r:6,muerto:0,vy:0}));
  nuevoPajaro();actualizar();$('m').textContent='Arrastra el pájaro hacia atrás y suelta'}
function nuevoPajaro(){bx=SX;by=SY-6;bvx=0;bvy=0;birds=birds;estado=birds>0?'listo':'fin'}
function actualizar(){$('sc').textContent=pts;$('pj').textContent=birds}
function celdaSoporte(b){if(b.y+b.h>=GY-0.5)return true;return bloques.some(o=>o!==b&&!o.muerto&&Math.abs(o.y-(b.y+b.h))<1.5&&o.x<b.x+b.w&&o.x+o.w>b.x)}
function fisica(){
  if(estado==='volando'){
    bvy+=0.25;bx+=bvx;by+=bvy;
    if(by>=GY-4){by=GY-4;bvy=-bvy*0.3;bvx*=0.7;if(Math.abs(bvy)<0.6){bvy=0;bvx*=0.85}}
    if(Math.abs(bvx)<0.05&&bvy===0&&by>=GY-5){bvx=0;estado='parado'}
    for(const b of bloques){if(b.muerto)continue;
      const cx=Math.max(b.x,Math.min(bx,b.x+b.w)),cy=Math.max(b.y,Math.min(by,b.y+b.h));
      const dx=bx-cx,dy=by-cy;if(dx*dx+dy*dy<16){const v=Math.hypot(bvx,bvy);
        if(v>2){b.hp-=v/3;pts+=20;SFX.hit()}
        if(Math.abs(bx-(b.x+b.w/2))/(b.w/2)>Math.abs(by-(b.y+b.h/2))/(b.h/2))bvx=-bvx*0.4;else bvy=-bvy*0.4;
        if(b.hp<=0){b.muerto=1;pts+=30;SFX.pickup()}}}
    for(const c of cerdos){if(c.muerto)continue;if(Math.hypot(bx-c.x,by-c.y)<10){c.muerto=1;pts+=100;SFX.coin()}}
    if(bx>W+20||by>H+40)estado='parado';
  }
  for(const b of bloques){if(b.muerto)continue;
    if(!celdaSoporte(b)){b.vy+=0.3;b.y+=b.vy;
      for(const o of bloques){if(o===b||o.muerto)continue;if(o.x<b.x+b.w&&o.x+o.w>b.x&&b.y+b.h>o.y&&b.y+b.h-b.vy<=o.y+1){b.y=o.y-b.h;if(b.vy>4&&b.t==='w'){b.hp-=1}b.vy=0}}
      if(b.y+b.h>=GY){b.y=GY-b.h;if(b.vy>4&&b.t==='w')b.hp-=1;b.vy=0}
      if(b.hp<=0){b.muerto=1;pts+=30}
    } else {b.vy=0}
    if(b.vy>2)for(const c of cerdos){if(!c.muerto&&c.x>b.x-4&&c.x<b.x+b.w+4&&c.y>b.y-8&&c.y<b.y+b.h+8){c.muerto=1;pts+=100}}
  }
  for(const c of cerdos){if(c.muerto)continue;
    const sop=c.y+c.r>=GY-0.5||bloques.some(b=>!b.muerto&&b.x<c.x+6&&b.x+b.w>c.x-6&&Math.abs(b.y-(c.y+c.r))<1.5);
    if(!sop){c.vy+=0.3;c.y+=c.vy;
      for(const b of bloques){if(b.muerto)continue;if(b.x<c.x+6&&b.x+b.w>c.x-6&&c.y+c.r>b.y&&c.y+c.r-c.vy<=b.y+1){c.y=b.y-c.r;c.vy=0}}
      if(c.y+c.r>=GY){c.y=GY-c.r;c.vy=0}
    } else c.vy=0}
  const mov=estado==='volando'||bloques.some(b=>!b.muerto&&b.vy!==0);
  if(!mov&&estado!=='listo'&&estado!=='fin'&&estado!=='ganado'&&estado!=='perdido'&&estado!=='arrastrando'){quieto++}else quieto=0;
  if(quieto>40&&estado!=='listo'&&estado!=='arrastrando'){quieto=0;evaluar()}
  actualizar()}
function evaluar(){
  const vivos=cerdos.filter(c=>!c.muerto).length;
  if(vivos===0){const left=birds;const e=left>=2?3:left===1?2:1;if(e>stars[nivel])stars[nivel]=e;if(nivel+2>desbloq&&nivel+1<NIV.length){desbloq=nivel+2;REG.set('rich_angry_desbloq',desbloq)}REG.set('rich_angry_stars',stars);estado='ganado';$('m').textContent='¡Ganaste! '+'★'.repeat(e)+' · toca para seguir';SFX.win();return}
  if(birds<=0){estado='perdido';$('m').textContent='Se acabaron los pájaros · toca para reintentar';SFX.hurt();return}
  nuevoPajaro();$('m').textContent='Quedan '+vivos+' cerdos'}
function trayectoria(){const pts2=[];let px=bx,py=by,vx=pull.vx,vy=pull.vy;for(let i=0;i<50;i++){vy+=0.25;px+=vx;py+=vy;if(py>GY-4)break;if(i%3===0)pts2.push([px,py])}return pts2}
function dibujar(){
  x.fillStyle='#8ecbff';x.fillRect(0,0,W,H);
  x.fillStyle='#ffffff';x.beginPath();x.arc(260,30,10,0,7);x.arc(272,26,8,0,7);x.fill();
  x.fillStyle='#6fbf5f';x.fillRect(0,GY,W,H-GY);
  x.fillStyle='#5a3d2b';x.fillRect(SX-3,SY,5,GY-SY);
  x.strokeStyle='#5a3d2b';x.lineWidth=3;x.beginPath();x.moveTo(SX-6,SY-4);x.lineTo(SX-2,SY+2);x.lineTo(SX+3,SY-4);x.stroke();
  for(const b of bloques){if(b.muerto)continue;x.fillStyle=b.t==='s'?'#9aa3ad':'#c48a4a';x.fillRect(b.x,b.y,b.w,b.h);x.strokeStyle='rgba(0,0,0,.35)';x.strokeRect(b.x+.5,b.y+.5,b.w-1,b.h-1)}
  for(const c of cerdos){if(c.muerto)continue;x.fillStyle='#5cb85c';x.beginPath();x.arc(c.x,c.y,c.r,0,7);x.fill();x.fillStyle='#fff';x.fillRect(c.x-3,c.y-2,2,2);x.fillRect(c.x+1,c.y-2,2,2)}
  if(pull&&estado==='arrastrando'){x.fillStyle='rgba(255,255,255,.7)';for(const p of trayectoria()){x.beginPath();x.arc(p[0],p[1],1.3,0,7);x.fill()}}
  if(estado!=='fin'&&estado!=='perdido'&&estado!=='ganado'){x.fillStyle='#e53935';x.beginPath();x.arc(bx,by,4,0,7);x.fill();x.fillStyle='#fff';x.fillRect(bx+1,by-2,2,2)}
  requestAnimationFrame(dibujar)}
function pos(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height}}
cv.addEventListener('pointerdown',e=>{e.preventDefault();
  if(estado==='ganado'){nivel<NIV.length-1?cargar(nivel+1):pintarMenu();return}
  if(estado==='perdido'){cargar(nivel);return}
  if(estado!=='listo')return;const p=pos(e);if(Math.hypot(p.x-bx,p.y-by)<18){arrastrando=1;estado='arrastrando'}});
cv.addEventListener('pointermove',e=>{if(!arrastrando)return;e.preventDefault();const p=pos(e);let dx=SX-p.x,dy=SY-p.y;const L=Math.hypot(dx,dy);const m=Math.min(L,48);if(L>0){dx=dx/L*m;dy=dy/L*m}bx=SX-dx;by=SY-dy;pull={vx:dx*0.2,vy:dy*0.2}});
cv.addEventListener('pointerup',e=>{if(!arrastrando)return;arrastrando=0;
  if(pull&&Math.hypot(pull.vx,pull.vy)>0.5){bvx=pull.vx;bvy=pull.vy;birds--;estado='volando';quieto=0;SFX.shot();$('m').textContent='¡Pájaro en vuelo!'}else{bx=SX;by=SY-6;estado='listo'}
  pull=null;actualizar()});
cv.addEventListener('pointercancel',()=>{arrastrando=0;bx=SX;by=SY-6;estado='listo';pull=null});
$('rei').onclick=()=>cargar(nivel);
$('niv').onclick=()=>pintarMenu();
cargar(0);
setInterval(fisica,16);
requestAnimationFrame(dibujar);
</script></body>`;
