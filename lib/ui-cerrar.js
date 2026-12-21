// Barra superior con ⛶ (pantalla completa) y ✕ (colapsar). Se aplica a cada juego individual.
const CERRAR = `<script>(function(){
const barra=document.createElement('div');
barra.style.cssText='display:flex;justify-content:flex-end;gap:6px;padding:6px 8px 0';
const fs=document.createElement('button');fs.textContent='⛶';
fs.style.cssText='width:32px;height:28px;padding:0;border:0;border-radius:8px;background:#7afcff;color:#222;font-size:15px;font-weight:bold';
fs.onclick=function(e){e.stopPropagation();const el=document.documentElement;
 const p=el.requestFullscreen?el.requestFullscreen():(el.webkitRequestFullscreen&&el.webkitRequestFullscreen());
 if(p&&p.catch)p.catch(()=>{});};
const b=document.createElement('button');b.textContent='✕';
b.style.cssText='width:32px;height:28px;padding:0;border:0;border-radius:8px;background:#ff3b4e;color:#fff;font-size:14px;font-weight:bold';
const mini=document.createElement('div');mini.textContent='🎮 Toca ▢ para abrir';
mini.style.cssText='display:none;font:bold 13px Arial;color:#eee;padding:8px 10px';
let abierto=1;
b.onclick=function(e){e.stopPropagation();abierto=!abierto;
 [...document.body.children].forEach(h=>{if(h!==barra&&h!==mini)h.style.display=abierto?'':'none'});
 mini.style.display=abierto?'none':'block';
 barra.style.display=abierto?'flex':'none';
 document.body.style.height=abierto?'':'40px';
 document.body.style.overflow=abierto?'':'hidden';
 b.textContent=abierto?'✕':'▢'};
barra.appendChild(fs);barra.appendChild(b);
document.body.insertBefore(mini,document.body.firstChild);
document.body.insertBefore(barra,document.body.firstChild);
})();</script>`;

function conCerrar(html) {
  return html.includes('</body>') ? html.replace('</body>', CERRAR + '</body>') : html + CERRAR;
}

module.exports = { conCerrar };
