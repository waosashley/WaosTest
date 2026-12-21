const fs = require('fs');
const path = require('path');

const RUTA = path.join(__dirname, '..', 'assets', 'batalla.b64');
let cache;

function base64Musica() {
  if (cache !== undefined) return cache;
  try {
    cache = fs.readFileSync(RUTA, 'utf8').replace(/\s+/g, '');
  } catch (e) {
    cache = '';
  }
  return cache;
}

// Los navegadores bloquean el autoplay: la música arranca en el primer toque.
function conMusica(html) {
  const b64 = base64Musica();
  if (!b64) return html;
  const bloque = `<audio id="bgm" loop preload="auto" src="data:audio/mpeg;base64,${b64}"></audio>
<script>(function(){const a=document.getElementById('bgm');a.volume=0.35;function arrancar(){if(!a.paused)return;a.play().catch(()=>{})}
['pointerdown','keydown','click'].forEach(ev=>document.addEventListener(ev,arrancar,{once:false}));
})();</script>`;
  return html.includes('</body>') ? html.replace('</body>', bloque + '</body>') : html + bloque;
}

module.exports = { conMusica };
