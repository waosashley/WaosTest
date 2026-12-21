const fs = require('fs');
const path = require('path');
const B64 = fs.readFileSync(path.join(__dirname, '..', 'assets', 'batalla.b64'), 'utf8').replace(/\s+/g, '');
module.exports = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:14px;background:#111;color:#eee;font-family:Arial,sans-serif;font-size:14px">
<h2 style="color:#ff3b4e;margin:0 0 10px">Test de música</h2>
<div id="s" style="margin:8px 0;color:#ccc">Listo. Toca un botón.</div>
<button id="b1" style="padding:10px;margin:4px 0;width:100%">1) Web Audio (decodificar y loop)</button>
<button id="b2" style="padding:10px;margin:4px 0;width:100%">2) Elemento audio con Blob URL</button>
<button id="b3" style="padding:10px;margin:4px 0;width:100%">3) Parar</button>
<script>
const B64='${B64}';
const S=t=>document.getElementById('s').textContent=t;
function bytes(){const bin=atob(B64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u}
let ctx=null,src=null,aud=null;
document.getElementById('b1').onclick=async()=>{
  try{
    S('Creando contexto...');
    ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();
    if(ctx.state==='suspended')await ctx.resume();
    S('Decodificando '+Math.round(B64.length*0.75/1024)+' KB...');
    const buf=await ctx.decodeAudioData(bytes().buffer.slice(0));
    S('Decodificado ('+buf.duration.toFixed(1)+' s). Reproduciendo...');
    if(src)src.stop();
    src=ctx.createBufferSource();src.buffer=buf;src.loop=true;src.connect(ctx.destination);src.start();
    S('✅ Web Audio sonando, estado '+ctx.state);
  }catch(e){S('❌ Web Audio: '+(e&&e.message||e))}
};
document.getElementById('b2').onclick=()=>{
  try{
    const url=URL.createObjectURL(new Blob([bytes()],{type:'audio/mpeg'}));
    aud=aud||new Audio();aud.src=url;aud.loop=true;
    aud.play().then(()=>S('✅ Elemento audio sonando')).catch(e=>S('❌ Elemento audio: '+e.name+' '+e.message));
  }catch(e){S('❌ Blob: '+e.message)}
};
document.getElementById('b3').onclick=()=>{if(src){src.stop();src=null}if(aud){aud.pause()}S('Parado')};
</script></body></html>`;
