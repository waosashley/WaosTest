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

// Web Audio en vez de <audio>: la tarjeta bloquea data: URI en elementos de audio.
// Los navegadores exigen gesto del usuario, así que arranca en el primer toque.
// Muestra el estado en el texto #m del juego para diagnosticar.
function conMusica(html) {
  const b64 = base64Musica();
  if (!b64) return html;
  const bloque = `<script>(function(){const B64='${b64}';let ctx=null,buf=null,src=null,dec=0;
function st(t){const m=document.getElementById('m');if(m)m.textContent='Música: '+t}
function bytes(){const bin=atob(B64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u.buffer}
function play(){if(src||!buf)return;src=ctx.createBufferSource();src.buffer=buf;src.loop=true;const g=ctx.createGain();g.gain.value=0.35;src.connect(g);g.connect(ctx.destination);src.start();st('sonando')}
function arrancar(){try{if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)();st('contexto creado')}if(ctx.state==='suspended')ctx.resume();if(buf)return play();if(dec)return;dec=1;st('decodificando');ctx.decodeAudioData(bytes(),b=>{buf=b;dec=0;play()},e=>{dec=0;st('error al decodificar')})}catch(e){st('error: '+e.message)}}
['pointerdown','keydown','click'].forEach(ev=>document.addEventListener(ev,arrancar));
st('toca la pantalla para iniciar');
})();</script>`;
  return html.includes('</body>') ? html.replace('</body>', bloque + '</body>') : html + bloque;
}

module.exports = { conMusica };
