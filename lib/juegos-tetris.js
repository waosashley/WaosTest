const SONIDO = require('./juegos-sonido');
const REGISTROS = require('./records-db');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:none}.w{max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:10px}.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.k{font-size:10px;letter-spacing:2px;color:#7afcff}.t{font-weight:bold;font-size:16px}.s{text-align:right;font-size:12px}.cv{width:100%;max-width:140px;display:block;margin:0 auto;background:#000;border-radius:8px}.r{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:8px}button{background:#7afcff;color:#222;border:0;border-radius:10px;padding:10px 4px;font-size:16px;font-weight:bold;width:100%}.m{margin-top:6px;font-size:12px;color:#ccc;text-align:center}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Tetris</div></div><div class="s"><b id="sc">0</b> pts<br><i id="bs">BEST 0</i> · L<span id="ln">0</span> · N<span id="lv">1</span></div></div>
<canvas id="g" class="cv" width="140" height="280"></canvas>
<div class="r"><button id="lf">◀</button><button id="rot">⟳</button><button id="rt">▶</button><button id="dn">▼</button><button id="drop">DROP</button><span></span></div>
<div class="m" id="m">◀ ▶ mover · ⟳ girar · ▼ bajar · DROP soltar</div></div></div>
<script>
${SONIDO}
${REGISTROS}
const $=i=>document.getElementById(i);
const W=10,H=20,C=14,cv=$('g'),x=cv.getContext('2d');
const SH={I:[[1,1,1,1]],O:[[1,1],[1,1]],T:[[0,1,0],[1,1,1]],S:[[0,1,1],[1,1,0]],Z:[[1,1,0],[0,1,1]],J:[[1,0,0],[1,1,1]],L:[[0,0,1],[1,1,1]]};
const COL={I:'#7afcff',O:'#ffe66d',T:'#c77dff',S:'#6bcb77',Z:'#ff6b6b',J:'#4d96ff',L:'#ffa94d'};
const KS=Object.keys(SH);
let G,cur,nxt,sc,lines,lvl,over,best=0,tid=0;
REG.get('rich_tetris',v=>{best=+v||0;$('bs').textContent='BEST '+best});
$('bs').textContent='BEST '+best;
function vacio(){G=[];for(let r=0;r<H;r++)G.push(Array(W).fill(0))}
function pieza(){const k=KS[Math.random()*KS.length|0];return {k,m:SH[k].map(r=>r.slice()),x:3,y:0}}
function choca(m,px,py){for(let r=0;r<m.length;r++)for(let c=0;c<m[r].length;c++){if(!m[r][c])continue;const X=px+c,Y=py+r;if(X<0||X>=W||Y>=H)return true;if(Y>=0&&G[Y][X])return true}return false}
function fijar(){cur.m.forEach((row,r)=>row.forEach((v,c)=>{if(v&&cur.y+r>=0)G[cur.y+r][cur.x+c]=cur.k}));
  let n=0;G=G.filter(row=>{if(row.every(v=>v)){n++;return false}return true});
  while(G.length<H)G.unshift(Array(W).fill(0));
  if(n){sc+=[0,100,300,500,800][n]*lvl;lines+=n;lvl=1+Math.floor(lines/10);SFX.pickup();guardar()}
  cur=nxt;nxt=pieza();
  if(choca(cur.m,cur.x,cur.y)){over=1;$('m').textContent='Game over · toca para reiniciar';SFX.hurt();guardar()}}
function caer(){if(over)return;if(!choca(cur.m,cur.x,cur.y+1))cur.y++;else fijar();draw()}
function mover(dx){if(over)return;if(!choca(cur.m,cur.x+dx,cur.y)){cur.x+=dx;draw()}}
function rotar(){if(over)return;const m=cur.m,t=m[0].map((_,i)=>m.map(r=>r[i]).reverse());for(const dx of [0,-1,1,-2,2]){if(!choca(t,cur.x+dx,cur.y)){cur.m=t;cur.x+=dx;draw();return}}}
function soltar(){if(over)return;while(!choca(cur.m,cur.x,cur.y+1))cur.y++;fijar();draw()}
function guardar(){if(sc>best){best=sc;REG.set('rich_tetris',best)}$('bs').textContent='BEST '+best}
function ritmo(){return Math.max(90,620-(lvl-1)*55)}
function bucle(){clearTimeout(tid);tid=setTimeout(()=>{caer();if(!over)bucle()},ritmo())}
function celda(c,r,col){x.fillStyle=col;x.fillRect(c*C+1,r*C+1,C-2,C-2)}
function draw(){x.fillStyle='#000';x.fillRect(0,0,cv.width,cv.height);
  for(let r=0;r<H;r++)for(let c=0;c<W;c++)if(G[r][c])celda(c,r,COL[G[r][c]]);
  if(cur&&!over)cur.m.forEach((row,r)=>row.forEach((v,c)=>{if(v&&cur.y+r>=0)celda(cur.x+c,cur.y+r,COL[cur.k])}));
  $('sc').textContent=sc;$('ln').textContent=lines;$('lv').textContent=lvl}
function reiniciar(){vacio();sc=0;lines=0;lvl=1;over=0;nxt=pieza();cur=pieza();$('m').textContent='◀ ▶ mover · ⟳ girar · ▼ bajar · DROP soltar';guardar();draw();bucle()}
document.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'){e.preventDefault();mover(-1)}
  else if(e.key==='ArrowRight'){e.preventDefault();mover(1)}
  else if(e.key==='ArrowUp'){e.preventDefault();rotar()}
  else if(e.key==='ArrowDown'){e.preventDefault();caer()}
  else if(e.key===' '){e.preventDefault();soltar()}});
[['lf',()=>mover(-1)],['rt',()=>mover(1)],['rot',rotar],['dn',caer],['drop',soltar]].forEach(([id,f])=>$(id).addEventListener('pointerdown',e=>{e.preventDefault();if(over)return reiniciar();f()}));
cv.addEventListener('pointerdown',e=>{if(over)reiniciar()});
reiniciar();
</script></body>`;
