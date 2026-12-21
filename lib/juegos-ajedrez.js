const SONIDO = require('./juegos-sonido');
module.exports = `<style>*{-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;box-sizing:border-box}body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee;touch-action:manipulation}.w{width:100%;max-width:340px;margin:auto;padding:10px}.c{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px;overflow:hidden}.h{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.12);display:flex;justify-content:space-between;align-items:center}.k{font-size:10px;letter-spacing:1.5px;color:rgba(255,255,255,.45)}.t{font-size:18px;font-weight:bold;color:#fff}.s{text-align:right}.s b{display:block;font-size:14px;color:#fff}.s i{font-style:normal;font-size:10px;color:rgba(255,255,255,.4)}.b{padding:12px}.m{text-align:center;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6);min-height:15px}.cv{display:block;width:100%;height:auto;border-radius:12px;touch-action:none}button.nv{font:inherit;font-size:12px;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:8px 4px;touch-action:none}button.nv.on{background:#ff3b4e;border-color:#ff3b4e}.r{display:flex;gap:6px;margin-top:10px}.r>*{flex:1}</style>
<body><div class="w"><div class="c"><div class="h"><div><div class="k">ARCADE</div><div class="t">Ajedrez</div></div><div class="s"><b id="sc">Tu turno</b><i id="bs">Blancas</i></div></div><div class="b">
<canvas id="g" class="cv" width="320" height="320"></canvas>
<div class="r"><button class="nv" id="n-facil">Fácil</button><button class="nv" id="n-medio">Medio</button><button class="nv" id="n-tryhard">Tryhard</button></div>
<div class="m" id="m">Toca una pieza blanca y luego su destino</div></div></div></div>
<script>
${SONIDO}
const $=i=>document.getElementById(i);
const TAM=40,cv=$('g'),x=cv.getContext('2d');
const VALOR={P:100,N:320,B:330,R:500,Q:900,K:0};
const TABLA_CENTRO=[0,0,0,0,0,0,0,0,5,10,10,-5,-5,10,10,5,0,0,0,10,20,20,10,0,0,0,5,5,10,25,25,10,5,5,10,10,20,30,30,20,10,10,20,20,20,30,30,30,30,20,20,10,10,10,10,20,20,20,20,10,10,5,5,5,10,10,10,10,5,5,0,0,0,0,0,0,0,0,0,0];
const DIR_DIAG=[[-1,-1],[-1,1],[1,-1],[1,1]];
const DIR_RECTA=[[-1,0],[1,0],[0,-1],[0,1]];
const SALTOS_N=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const SALTOS_K=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const INICIAL=['r','n','b','q','k','b','n','r','p','p','p','p','p','p','p','p','','','','','','','','','','','','','','','','','','','','','','','','','','','','','','','','','P','P','P','P','P','P','P','P','R','N','B','Q','K','B','N','R'];
let b,turno,sel,objetivos,fin,derechos;
function enroques(tab,bando,i,out){
  const w=bando==='w';
  const base=w?60:4;
  if(i!==base)return;
  const dk=w?derechos.K:derechos.k,dq=w?derechos.Q:derechos.q;
  const torre=w?'R':'r';
  if(dk&&!tab[base+1]&&!tab[base+2]&&tab[base+3]===torre)out.push({from:base,to:base+2,enroque:true});
  if(dq&&!tab[base-1]&&!tab[base-2]&&!tab[base-3]&&tab[base-4]===torre)out.push({from:base,to:base-2,enroque:true});
}
function actualizarDerechos(m){
  const p=b[m.from];
  if(p==='K'){derechos.K=false;derechos.Q=false}
  if(p==='k'){derechos.k=false;derechos.q=false}
  for(const sq of [m.from,m.to]){
    if(sq===56)derechos.Q=false;
    if(sq===63)derechos.K=false;
    if(sq===0)derechos.q=false;
    if(sq===7)derechos.k=false;
  }
}
function esBlanca(p){return p!==''&&p===p.toUpperCase()}
function esNegra(p){return p!==''&&p===p.toLowerCase()}
function delBando(p,bando){return bando==='w'?esBlanca(p):esNegra(p)}
function enemigo(p,bando){return bando==='w'?esNegra(p):esBlanca(p)}
function pseudo(tab,bando){
  const out=[];
  for(let i=0;i<64;i++){
    const p=tab[i];if(!p||!delBando(p,bando))continue;
    const r=i>>3,c=i&7,t=p.toUpperCase();
    const dentro=(rr,cc)=>rr>=0&&rr<8&&cc>=0&&cc<8;
    if(t==='P'){
      const d=bando==='w'?-1:1,ini=bando==='w'?6:1;
      const nr=r+d;
      if(dentro(nr,c)&&!tab[nr*8+c]){
        out.push({from:i,to:nr*8+c});
        const nr2=r+2*d;
        if(r===ini&&!tab[nr2*8+c])out.push({from:i,to:nr2*8+c});
      }
      for(const dc of [-1,1]){
        const nc=c+dc;
        if(dentro(nr,nc)&&tab[nr*8+nc]&&enemigo(tab[nr*8+nc],bando))out.push({from:i,to:nr*8+nc});
      }
    }else if(t==='N'||t==='K'){
      for(const [dr,dc] of (t==='N'?SALTOS_N:SALTOS_K)){
        const rr=r+dr,cc=c+dc;
        if(!dentro(rr,cc))continue;
        const j=rr*8+cc;
        if(!tab[j]||enemigo(tab[j],bando))out.push({from:i,to:j});
      }
      if(t==='K')enroques(tab,bando,i,out);
    }else{
      const dirs=t==='B'?DIR_DIAG:t==='R'?DIR_RECTA:[...DIR_DIAG,...DIR_RECTA];
      for(const [dr,dc] of dirs){
        let rr=r+dr,cc=c+dc;
        while(dentro(rr,cc)){
          const j=rr*8+cc;
          if(!tab[j]){out.push({from:i,to:j})}
          else{if(enemigo(tab[j],bando))out.push({from:i,to:j});break}
          rr+=dr;cc+=dc;
        }
      }
    }
  }
  return out;
}
function aplicar(tab,m){
  const nt=tab.slice();const p=nt[m.from];
  nt[m.to]=p;nt[m.from]='';
  if(p==='P'&&m.to<8)nt[m.to]='Q';
  if(p==='p'&&m.to>=56)nt[m.to]='q';
  if(m.enroque){
    const torres={62:[63,61],58:[56,59],6:[7,5],2:[0,3]};
    const [de,a]=torres[m.to];
    nt[a]=nt[de];nt[de]='';
  }
  return nt;
}
function enJaque(tab,bando){
  const rey=bando==='w'?'K':'k';
  const idx=tab.indexOf(rey);
  if(idx<0)return true;
  const otro=bando==='w'?'b':'w';
  return pseudo(tab,otro).some(m=>m.to===idx);
}
function legales(tab,bando){
  return pseudo(tab,bando).filter(m=>{
    if(enJaque(aplicar(tab,m),bando))return false;
    if(m.enroque){
      if(enJaque(tab,bando))return false;
      const medio=(m.from+m.to)/2;
      if(enJaque(aplicar(tab,{from:m.from,to:medio}),bando))return false;
    }
    return true;
  });
}
function evaluar(tab){
  let s=0;
  for(let i=0;i<64;i++){
    const p=tab[i];if(!p)continue;
    const v=VALOR[p.toUpperCase()]+(p.toUpperCase()==='P'?0:0);
    s+=esBlanca(p)?v:-v;
  }
  return s;
}
function minimax(tab,bando,prof,alfa,beta){
  if(prof===0)return evaluar(tab);
  const ms=legales(tab,bando);
  if(ms.length===0)return enJaque(tab,bando)?(bando==='w'?-99999:99999):0;
  if(bando==='w'){
    let mejor=-Infinity;
    for(const m of ms){
      const v=minimax(aplicar(tab,m),'b',prof-1,alfa,beta);
      if(v>mejor)mejor=v;
      if(mejor>alfa)alfa=mejor;
      if(beta<=alfa)break;
    }
    return mejor;
  }
  let mejor=Infinity;
  for(const m of ms){
    const v=minimax(aplicar(tab,m),'w',prof-1,alfa,beta);
    if(v<mejor)mejor=v;
    if(mejor<beta)beta=mejor;
    if(beta<=alfa)break;
  }
  return mejor;
}
const NIVELES={facil:{prof:1,ruido:150,azar:0.25},medio:{prof:2,ruido:25,azar:0},tryhard:{prof:3,ruido:0,azar:0}};
let nivel='medio';
function mejorJugadaNegra(){
  const ms=legales(b,'b');
  if(!ms.length)return null;
  const cfg=NIVELES[nivel];
  if(Math.random()<cfg.azar)return ms[Math.floor(Math.random()*ms.length)];
  let mejor=null,mejorV=Infinity;
  for(const m of ms){
    const v=minimax(aplicar(b,m),'w',cfg.prof-1,-Infinity,Infinity)+(Math.random()*2-1)*cfg.ruido;
    if(v<mejorV){mejorV=v;mejor=m}
  }
  return mejor;
}
function reiniciar(){
  b=INICIAL.slice();turno='w';sel=null;objetivos=[];fin=false;derechos={K:true,Q:true,k:true,q:true};
  $('sc').textContent='Tu turno';$('bs').textContent='Blancas';
  $('m').textContent='Toca una pieza blanca y luego su destino';
  dibujar();
}
function estado(){
  const ms=legales(b,turno);
  if(ms.length>0)return;
  fin=true;
  if(enJaque(b,turno)){
    const gana=turno==='w'?'Negras':'Blancas';
    $('m').textContent='¡Jaque mate! Ganan '+gana+'. Toca para jugar de nuevo';
    if(gana==='Blancas')SFX.win();else SFX.hurt();
  }else $('m').textContent='Tablas por ahogado. Toca para jugar de nuevo';
}
function jugarHumano(m){
  actualizarDerechos(m);
  b=aplicar(b,m);
  sel=null;objetivos=[];
  if(enJaque(b,'b')){$('m').textContent='¡Jaque!'}
  turno='b';
  estado();
  if(fin){dibujar();return}
  setTimeout(()=>{
    const m=mejorJugadaNegra();
    if(!m){estado();dibujar();return}
    actualizarDerechos(m);
    b=aplicar(b,m);turno='w';
    $('sc').textContent='Tu turno';
    if(!fin)$('m').textContent=enJaque(b,'w')?'¡Jaque! Tu turno':'Tu turno';
    estado();
    dibujar();
  },250);
}
function alClic(idx){
  if(fin){reiniciar();return}
  if(turno!=='w')return;
  if(sel!==null&&objetivos.includes(idx)){
    const m=legales(b,'w').find(q=>q.from===sel&&q.to===idx);
    jugarHumano(m);return
  }
  if(esBlanca(b[idx])){
    sel=idx;
    objetivos=legales(b,'w').filter(m=>m.from===idx).map(m=>m.to);
  }else{sel=null;objetivos=[]}
  dibujar();
}
cv.addEventListener('pointerdown',e=>{
  e.preventDefault();
  const r=cv.getBoundingClientRect();
  const c=Math.floor((e.clientX-r.left)*320/r.width/TAM);
  const f=Math.floor((e.clientY-r.top)*320/r.height/TAM);
  if(c<0||c>7||f<0||f>7)return;
  alClic(f*8+c);
});
const GLIFO={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
function dibujar(){
  for(let i=0;i<64;i++){
    const r=i>>3,c=i&7;
    const oscuro=(r+c)%2===1;
    x.fillStyle=oscuro?'#b58863':'#f0d9b5';
    if(i===sel)x.fillStyle='#f6f669';
    x.fillRect(c*TAM,r*TAM,TAM,TAM);
    if(objetivos.includes(i)){
      x.fillStyle='rgba(0,0,0,.25)';x.beginPath();x.arc(c*TAM+TAM/2,r*TAM+TAM/2,6,0,7);x.fill();
    }
    const p=b[i];
    if(p){
      x.font='30px Arial, sans-serif';x.textAlign='center';x.textBaseline='middle';
      if(esBlanca(p)){x.fillStyle='#ffffff';x.strokeStyle='#222';x.lineWidth=1.5;x.strokeText(GLIFO[p],c*TAM+TAM/2,r*TAM+TAM/2+2);x.fillText(GLIFO[p],c*TAM+TAM/2,r*TAM+TAM/2+2)}
      else{x.fillStyle='#111';x.fillText(GLIFO[p],c*TAM+TAM/2,r*TAM+TAM/2+2)}
    }
  }
}
function ponerNivel(n){
  nivel=n;
  ['facil','medio','tryhard'].forEach(k=>$('n-'+k).classList.toggle('on',k===n));
  reiniciar();
}
['facil','medio','tryhard'].forEach(k=>$('n-'+k).addEventListener('pointerdown',e=>{e.preventDefault();ponerNivel(k)}));
ponerNivel('medio');
</script>`;
