module.exports = `<style>body{margin:0;background:transparent;font-family:Arial,sans-serif;color:#eee}.w{max-width:340px;margin:auto;padding:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.15);border-radius:16px}pre{white-space:pre-wrap;font-size:12px}</style>
<body><div class="w"><b>Test de red</b><pre id="r">Probando...</pre></div>
<script>
const r=document.getElementById('r');
const lines=['origen: '+location.origin,'online: '+navigator.onLine];
function out(){r.textContent=lines.join('\\n')}
out();
const pruebas=[['httpbin','https://httpbin.org/get'],['github','https://api.github.com/']];
pruebas.forEach(([n,u],i)=>{
  fetch(u,{mode:'cors'}).then(res=>{lines.push(n+': OK '+res.status)}).catch(e=>{lines.push(n+': ERROR '+e.message)}).finally(out);
});
</script>`;
