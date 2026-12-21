module.exports = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:14px;background:#111;color:#eee;font-family:Arial,sans-serif;font-size:14px">
<h2 style="color:#ff3b4e;margin:0 0 10px">Test de bloques script</h2>
<div id="r1">Bloque 1: ❌ no ejecutado</div>
<div id="r2">Bloque 2: ❌ no ejecutado</div>
<div id="r3">Bloque 3 (tras toque): ❌ no ejecutado</div>
<div id="r4">Audio Web Audio (tras toque): ⏳ esperando toque</div>
<script>
document.getElementById('r1').textContent='Bloque 1: ✅ ejecutado';
</script>
<script>
document.getElementById('r2').textContent='Bloque 2: ✅ ejecutado';
</script>
<script>
document.addEventListener('pointerdown',()=>{
  document.getElementById('r3').textContent='Bloque 3 (tras toque): ✅ toque recibido';
  try{
    const c=new (window.AudioContext||window.webkitAudioContext)();
    const o=c.createOscillator();o.connect(c.destination);o.frequency.value=440;o.start();o.stop(c.currentTime+0.4);
    document.getElementById('r4').textContent='Audio Web Audio (tras toque): ✅ beep enviado, estado '+c.state;
  }catch(e){document.getElementById('r4').textContent='Audio Web Audio: ❌ '+e.message}
});
</script>
</body></html>`;
