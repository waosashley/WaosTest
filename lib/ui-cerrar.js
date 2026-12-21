// Botón ✕ que colapsa el juego a una barra pequeña. Se aplica a cada juego individual.
const CERRAR = `<script>(function(){
const b=document.createElement('button');b.textContent='✕';
b.style.cssText='position:fixed;top:4px;right:4px;z-index:9999;width:30px;height:30px;padding:0;border:0;border-radius:15px;background:#ff3b4e;color:#fff;font-size:14px;font-weight:bold';
const barra=document.createElement('div');barra.textContent='🎮 Toca ▢ para abrir';
barra.style.cssText='display:none;font:bold 13px Arial;color:#eee;padding:10px 40px 0 10px';
const fs=document.createElement('button');fs.textContent='⛶';
fs.style.cssText='position:fixed;top:4px;right:40px;z-index:9999;width:30px;height:30px;padding:0;border:0;border-radius:15px;background:#7afcff;color:#222;font-size:14px;font-weight:bold';
fs.onclick=function(e){e.stopPropagation();const el=document.documentElement;
 const p=el.requestFullscreen?el.requestFullscreen():(el.webkitRequestFullscreen&&el.webkitRequestFullscreen());
 if(p&&p.catch)p.catch(()=>{});};
let abierto=1;
b.onclick=function(e){e.stopPropagation();abierto=!abierto;
 [...document.body.children].forEach(h=>{if(h!==b&&h!==barra&&h!==fs)h.style.display=abierto?'':'none'});
 barra.style.display=abierto?'none':'block';
 document.documentElement.style.height=abierto?'':'56px';
 document.body.style.height=abierto?'':'56px';
 document.documentElement.style.overflow=abierto?'':'hidden';
 document.body.style.overflow=abierto?'':'hidden';
 b.textContent=abierto?'✕':'▢'};
document.body.appendChild(barra);document.body.appendChild(fs);document.body.appendChild(b);
})();</script>`;

function conCerrar(html) {
  return html.includes('</body>') ? html.replace('</body>', CERRAR + '</body>') : html + CERRAR;
}

module.exports = { conCerrar };
