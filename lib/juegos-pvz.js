const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:none}.w{max-width:460px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:10px}.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.k{font-size:10px;letter-spacing:2px;color:#9be564}.t{font-weight:bold;font-size:16px}.s{text-align:right;font-size:12px}.cv{width:100%;display:block;background:#000;border-radius:8px}.r{display:flex;gap:6px;margin-top:8px}button{background:#9be564;color:#222;border:0;border-radius:10px;padding:8px 4px;font-size:14px;font-weight:bold;flex:1}.pr button{font-size:12px;padding:8px 2px}.pr button.sel{background:#fff;outline:2px solid #7afcff}.pr button:disabled{background:#444;color:#888}.m{margin-top:6px;font-size:12px;color:#ccc;text-align:center;min-height:16px}.lv{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px}.lv button{padding:8px 0;font-size:13px}.lv button:disabled{background:#444;color:#888}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Plantas vs Zombis</div></div><div class="s">Nivel <b id="nv">1</b>/20<br>☀ <b id="sol">0</b></div></div>
<canvas id="g" class="cv" width="420" height="270"></canvas>
<div class="r pr"><button id="pS">🌻 50</button><button id="pP">🌱 100</button><button id="pN">🥜 50</button><button id="pPala">⛏ Pala</button></div>
<div class="r"><button id="niv">Niveles</button><button id="rei">Reiniciar</button></div>
<div id="lvs" class="lv"></div>
<div class="m" id="m"></div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=420,H=270,X0=70,Y0=60,CW=36,CH=40,COLS=9,ROWS=5,NIVELES=20,DPS=100,PEA_DMG=20;
const PL={S:{emo:'🌻',coste:50,vida:300,recarga:0},P:{emo:'🌱',coste:100,vida:300,recarga:1400},N:{emo:'🥜',coste:50,vida:3000,recarga:0}};
const VIDA_Z={n:200,c:560,b:1100};
const cv=$('g'),x=cv.getContext('2d');
let nivel=0,estado='juego',sol=150,grid=[],zombies=[],peas=[],suns=[],spawnT=0,skyT=0,spawned=0,total=0,perdidas=0,sel=null,last=0,desbloq=1,stars=Array(NIVELES).fill(0);
REG.get('rich_pvz_stars',v=>{if(Array.isArray(v)&&v.length===NIVELES)stars=v});
REG.get('rich_pvz_desbloq',v=>{desbloq=+v||1});
function velocidad(n){return 0.0075+0.0008*n}
function intervalo(n){return Math.max(2600-n*110,1000)}
function cieloCada(n){return Math.max(8000-n*200,5000)}
function hud(){$('sol').textContent=sol}
function marcar(){for(const k of ['S','P','N'])$('p'+k).classList.toggle('sel',sel===k);$('pPala').classList.toggle('sel',sel==='pala')}
function elegir(t){sel=sel===t?null:t;marcar()}
function cargar(i){
  nivel=i;const n=i+1;
  grid=[];for(let r=0;r<ROWS;r++)grid.push(Array(COLS).fill(null));
  zombies=[];peas=[];suns=[];sol=150;spawned=0;total=5+2*n;perdidas=0;sel=null;estado='juego';
  spawnT=4000;skyT=5000;
  $('nv').textContent=n;
  $('m').textContent='Nivel '+n+' · '+total+' zombis en camino';
  marcar();hud();
}
function crearZombie(){
  const n=nivel+1;
  const pb=n>=5?Math.min(0.03*(n-4),0.35):0;
  const pc=n>=2?Math.min(0.05*(n-1),0.5):0;
  const r=Math.random();
  const tipo=r<pb?'b':r<pb+pc?'c':'n';
  const hp=VIDA_Z[tipo]*(1+0.03*(n-1));
  zombies.push({row:Math.floor(Math.random()*ROWS),x:W+10,v:velocidad(n),hp:hp,max:hp,tipo:tipo});
}
function perder(){estado='perdido';$('m').textContent='Los zombis llegaron a tu casa · toca para reintentar';SFX.hurt()}
function ganar(){
  estado='ganado';
  const n=nivel+1;
  const e=perdidas===0?3:perdidas<=2?2:1;
  if(e>stars[nivel])stars[nivel]=e;
  if(n+1>desbloq&&n<NIVELES){desbloq=n+1;REG.set('rich_pvz_desbloq',desbloq)}
  REG.set('rich_pvz_stars',stars);
  $('m').textContent='¡Nivel '+n+' superado! '+'★'.repeat(e)+' · toca para seguir';
  SFX.win();
}
function actualizar(dt){
  if(estado!=='juego')return;
  const n=nivel+1;
  skyT-=dt;
  if(skyT<=0){skyT=cieloCada(n);suns.push({x:X0+Math.random()*COLS*CW,y:-10,ty:Y0+Math.random()*ROWS*CH,vida:12000})}
  for(const s of suns){if(s.y<s.ty)s.y=Math.min(s.ty,s.y+0.05*dt);s.vida-=dt}
  suns=suns.filter(s=>s.vida>0);
  if(spawned<total){
    spawnT-=dt;
    if(spawnT<=0){
      spawnT=intervalo(n);
      const lote=Math.min(1+Math.floor(n/7),total-spawned);
      for(let k=0;k<lote;k++){crearZombie();spawned++}
    }
  }
  for(const fila of grid)for(const p of fila){
    if(!p)continue;
    if(p.tipo==='S'){p.t-=dt;if(p.t<=0){p.t=12000;suns.push({x:p.cx,y:p.cy,ty:p.cy,vida:9000})}}
    else if(p.tipo==='P'){p.t-=dt;if(p.t<=0&&zombies.some(z=>z.row===p.row&&z.x>p.cx)){p.t=PL.P.recarga;peas.push({x:p.cx+14,y:p.cy,row:p.row})}}
  }
  for(const z of zombies){
    const col=Math.floor((z.x-10-X0)/CW);
    const p=col>=0&&col<COLS?grid[z.row][col]:null;
    if(p){p.vida-=DPS*dt/1000;if(p.vida<=0){grid[p.row][p.col]=null;perdidas++;SFX.hurt()}}
    else z.x-=z.v*dt;
    if(z.x-10<X0-10){perder();return}
  }
  for(const q of peas)q.x+=0.3*dt;
  peas=peas.filter(q=>{
    if(q.x>W)return false;
    const z=zombies.find(z=>z.row===q.row&&z.hp>0&&Math.abs(q.x-z.x)<14);
    if(!z)return true;
    z.hp-=PEA_DMG;SFX.hit();return false;
  });
  const antes=zombies.length;
  zombies=zombies.filter(z=>z.hp>0);
  if(zombies.length<antes)SFX.pickup();
  if(spawned>=total&&zombies.length===0)ganar();
}
function barra(cx,y,f,color){x.fillStyle='rgba(0,0,0,.5)';x.fillRect(cx-12,y,24,4);x.fillStyle=color;x.fillRect(cx-12,y,24*Math.max(0,f),4)}
function dibujar(){
  x.fillStyle='#8ecbff';x.fillRect(0,0,W,H);
  x.fillStyle='#5a3d2b';x.fillRect(0,Y0,X0-4,ROWS*CH);
  for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){x.fillStyle=(r+c)%2?'#7fc24f':'#8fd15a';x.fillRect(X0+c*CW,Y0+r*CH,CW,CH)}
  x.textAlign='center';x.textBaseline='middle';
  for(const fila of grid)for(const p of fila){
    if(!p)continue;
    x.font='26px sans-serif';x.fillText(PL[p.tipo].emo,p.cx,p.cy);
    if(p.vida<p.max)barra(p.cx,p.cy-20,p.vida/p.max,'#6bcb77');
  }
  for(const z of zombies){
    const cy=Y0+z.row*CH+CH/2;
    x.font='28px sans-serif';x.fillText('🧟',z.x,cy);
    if(z.tipo==='c'){x.fillStyle='#ff9800';x.beginPath();x.moveTo(z.x-9,cy-12);x.lineTo(z.x+9,cy-12);x.lineTo(z.x,cy-24);x.fill()}
    if(z.tipo==='b'){x.fillStyle='#9aa3ad';x.fillRect(z.x-9,cy-16,18,8)}
    if(z.hp<z.max)barra(z.x,cy-30,z.hp/z.max,'#ff6b6b');
  }
  x.fillStyle='#3cb043';
  for(const q of peas){x.beginPath();x.arc(q.x,q.y,4,0,7);x.fill()}
  x.font='22px sans-serif';
  for(const s of suns)x.fillText('☀️',s.x,s.y);
}
function frame(ts){
  const dt=last?Math.min(ts-last,50):0;
  last=ts;
  actualizar(dt);
  hud();
  dibujar();
  requestAnimationFrame(frame);
}
function pos(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height}}
cv.addEventListener('pointerdown',e=>{
  e.preventDefault();
  if(estado==='ganado'){nivel<NIVELES-1?cargar(nivel+1):pintarMenu();return}
  if(estado==='perdido'){cargar(nivel);return}
  if(estado!=='juego')return;
  const p=pos(e);
  for(const s of suns){
    if(Math.hypot(p.x-s.x,p.y-s.y)<18){suns=suns.filter(q=>q!==s);sol+=25;SFX.coin();return}
  }
  const c=Math.floor((p.x-X0)/CW),r=Math.floor((p.y-Y0)/CH);
  if(c<0||c>=COLS||r<0||r>=ROWS||!sel)return;
  const cel=grid[r][c];
  if(sel==='pala'){if(cel){grid[r][c]=null;SFX.shot()}return}
  if(cel){$('m').textContent='Ya hay una planta ahí';return}
  const coste=PL[sel].coste;
  if(sol<coste){$('m').textContent='No tienes suficiente sol';return}
  sol-=coste;
  grid[r][c]={tipo:sel,row:r,col:c,cx:X0+c*CW+CW/2,cy:Y0+r*CH+CH/2,vida:PL[sel].vida,max:PL[sel].vida,t:sel==='S'?5000:0};
  SFX.pickup();sel=null;marcar();
});
function pintarMenu(){
  const cont=$('lvs');cont.innerHTML='';
  for(let i=0;i<NIVELES;i++){
    const b=document.createElement('button');
    b.textContent=(i+1)+(stars[i]?' ★'+stars[i]:'');
    b.disabled=i+1>desbloq;
    b.onclick=()=>{cargar(i);cont.innerHTML=''};
    cont.appendChild(b);
  }
}
$('pS').onclick=()=>elegir('S');
$('pP').onclick=()=>elegir('P');
$('pN').onclick=()=>elegir('N');
$('pPala').onclick=()=>elegir('pala');
$('rei').onclick=()=>cargar(nivel);
$('niv').onclick=()=>pintarMenu();
cargar(0);
requestAnimationFrame(frame);
</script></body>`;
