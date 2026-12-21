module.exports = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#111;color:#eee;font-family:Arial,sans-serif">
<h2 style="color:#ff3b4e;margin:0 0 10px">Test de audio</h2>
<p id="e" style="font-size:13px">1) Elige un archivo de audio (mp3)</p>
<input type="file" id="f" accept="audio/*" style="width:100%;font-size:16px;padding:8px;box-sizing:border-box">
<p id="m" style="font-size:13px;color:#aaa"></p>
<script>
const $=i=>document.getElementById(i);
$('f').addEventListener('change',async e=>{
  const file=e.target.files[0];
  if(!file){$('m').textContent='Sin archivo';return}
  $('m').textContent='Cargando '+file.name+' ('+Math.round(file.size/1024)+' KB)...';
  try{
    const ctx=new (window.AudioContext||window.webkitAudioContext)();
    const buf=await ctx.decodeAudioData(await file.arrayBuffer());
    const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);src.start();
    $('m').textContent='Reproduciendo: '+file.name;
  }catch(err){$('m').textContent='Error: '+err.message}
});
</script></body></html>`;
