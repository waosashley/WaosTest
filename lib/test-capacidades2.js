module.exports = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:14px;background:#111;color:#eee;font-family:Arial,sans-serif;font-size:14px">
<h2 style="color:#ff3b4e;margin:0 0 10px">Diagnóstico 2</h2>
<div id="r"></div>
<script>
const R=document.getElementById('r');
function fila(n,ok,x){const d=document.createElement('div');d.style.margin='6px 0';d.textContent=(ok?'✅ ':'❌ ')+n+(x?' — '+x:'');R.appendChild(d)}
function prueba(n,fn){try{const r=fn();if(r&&r.then)r.then(x=>fila(n,x[0],x[1])).catch(e=>fila(n,false,e.name));else fila(n,r[0],r[1])}catch(e){fila(n,false,e.name)}}
prueba('Voz (speechSynthesis)',()=>[!!window.speechSynthesis,'']);
prueba('WebGL',()=>{const c=document.createElement('canvas');return[!!(c.getContext('webgl')||c.getContext('experimental-webgl')),'']});
prueba('Web Worker (Blob)',()=>{const u=URL.createObjectURL(new Blob(['postMessage(1)']));const w=new Worker(u);return new Promise((res,rej)=>{w.onmessage=()=>res([true,'']);w.onerror=()=>res([false,'']);setTimeout(()=>res([false,'sin respuesta']),1500)})});
prueba('Gamepad',()=>[typeof navigator.getGamepads==='function','']);
prueba('Wake Lock',()=>[!!(navigator.wakeLock&&navigator.wakeLock.request),'']);
prueba('Orientación de pantalla',()=>[!!(screen.orientation&&screen.orientation.lock),'']);
prueba('Batería',()=>[!!navigator.getBattery,'']);
prueba('Notificaciones',()=>[typeof Notification!=='undefined','']);
prueba('Blob download',()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['x']));return[typeof a.download==='string','']});
prueba('Service Worker',()=>[!!navigator.serviceWorker,'']);
prueba('Vibración',()=>[typeof navigator.vibrate==='function','']);
prueba('SVG',()=>[!!document.createElementNS,'']);
</script></body></html>`;
