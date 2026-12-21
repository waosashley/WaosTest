module.exports = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:14px;background:#111;color:#eee;font-family:Arial,sans-serif;font-size:14px">
<h2 style="color:#ff3b4e;margin:0 0 10px">Diagnóstico del visor</h2>
<div id="r"></div>
<script>
const R=document.getElementById('r');
function fila(nombre,ok,extra){const d=document.createElement('div');d.style.margin='6px 0';d.textContent=(ok?'✅ ':'❌ ')+nombre+(extra?' — '+extra:'');R.appendChild(d)}
function prueba(nombre,fn){try{const r=fn();if(r&&r.then)r.then(x=>fila(nombre,x[0],x[1])).catch(e=>fila(nombre,false,e.name));else fila(nombre,r[0],r[1])}catch(e){fila(nombre,false,e.name)}}
prueba('Canvas',()=>[!!document.createElement('canvas').getContext('2d'),'']);
prueba('Web Audio',()=>{const C=window.AudioContext||window.webkitAudioContext;if(!C)return[false,''];const c=new C();return[true,c.state]});
prueba('Vibración',()=>[typeof navigator.vibrate==='function',navigator.vibrate?'':'no expuesta']);
prueba('Pantalla completa',()=>[!!document.documentElement.requestFullscreen,'']);
prueba('Giroscopio',()=>[typeof DeviceOrientationEvent!=='undefined',typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function'?'requiere permiso':'']);
prueba('localStorage',()=>{localStorage.setItem('t','1');return[localStorage.getItem('t')==='1','']});
prueba('IndexedDB',()=>[!!window.indexedDB,'']);
prueba('Clipboard',()=>[!!(navigator.clipboard&&navigator.clipboard.writeText),'']);
prueba('Share',()=>[typeof navigator.share==='function','']);
prueba('Micrófono (getUserMedia)',()=>[!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia),'']);
prueba('Fetch externo',()=>fetch('https://example.com',{mode:'no-cors'}).then(()=>[true,'']));
prueba('Origen',()=>[true,String(location.origin)]);
prueba('Selector de archivo (input)',()=>[!!document.createElement('input').files,'']);
</script></body></html>`;
