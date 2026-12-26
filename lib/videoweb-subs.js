const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const Subs = require('../panel/video-subs');

// Dibuja los subtítulos del video final con el mismo código que la página y los deja en un video transparente.
// Va en otro proceso y con prioridad baja: dibujar miles de cuadros pararía el bot.
const FUENTES = path.join(__dirname, '..', 'assets', 'fuentes'), FPS = 30;

// dueno.proceso: para poder cancelarlo. Devuelve { ruta, y } o null si no hay nada que mostrar.
function dibujar({ subs, W, H, total, salida }, dueno = {}) {
  return new Promise((bien, mal) => {
    const p = dueno.proceso = spawn(process.execPath, [__filename], { timeout: 20 * 60 * 1000, killSignal: 'SIGKILL' });
    try { os.setPriority(p.pid, 10); } catch {}
    let sale = '', err = '';
    p.stdout.on('data', d => { sale += d; });
    p.stderr.on('data', d => { err = (err + d).slice(-1500); });
    p.stdin.on('error', () => {});
    p.on('error', mal);
    p.on('close', c => { dueno.proceso = null; if (c !== 0) return mal(new Error(`subtítulos: ${err.trim().split('\n').at(-1) || 'se cortó'}`)); try { bien(JSON.parse(sale)); } catch (e) { mal(e); } });
    p.stdin.end(JSON.stringify({ subs, W, H, total, salida, ffmpeg: require('./ffmpeg').FFMPEG }));
  });
}

async function hacer({ subs, W, H, total, salida, ffmpeg }) {
  const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
  for (const f of Subs.LETRAS) GlobalFonts.registerFromPath(path.join(FUENTES, `${f.replace(/ /g, '')}.ttf`), f);
  const s = { ...subs, frases: subs.frases.filter(f => f.t0 < total) };
  if (!s.frases.length) return null;
  const { y, h } = Subs.franja(createCanvas(8, 8).getContext('2d'), s, W, H), cv = createCanvas(W, h), x = cv.getContext('2d');
  const cuadros = Math.ceil(Math.min(total, s.frases.at(-1).t1) * FPS) + 1;
  const p = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${h}`, '-r', String(FPS), '-i', 'pipe:0',
    // Dos pistas: el color y la transparencia. Sin pérdida ocuparía varios GB en un video de 10 minutos.
    '-filter_complex', '[0:v]split[a][b];[a]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[c];[b]alphaextract,format=gray[t]',
    '-map', '[c]', '-map', '[t]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', salida], { stdio: ['pipe', 'ignore', 'inherit'] });
  const fin = new Promise((ok, no) => { p.on('error', no); p.on('close', c => (c === 0 ? ok() : no(new Error('ffmpeg falló')))); });
  p.stdin.on('error', () => {});
  let antes = null, datos = null;
  for (let i = 0; i < cuadros; i++) {
    const tt = (i + 0.01) / FPS, k = Subs.clave(s, tt);
    if (k === null || k !== antes) {
      x.clearRect(0, 0, W, h);
      x.save(); x.translate(0, -y); Subs.dibujar(x, s, W, H, tt); x.restore();
      datos = Buffer.from(x.getImageData(0, 0, W, h).data.buffer);
    }
    antes = k;
    if (!p.stdin.write(datos)) await Promise.race([new Promise(ok => p.stdin.once('drain', ok)), fin]);
  }
  p.stdin.end();
  await fin;
  return { ruta: salida, y };
}

if (require.main === module) hacer(JSON.parse(fs.readFileSync(0, 'utf8'))).then(r => process.stdout.write(JSON.stringify(r))).catch(e => { console.error(e.message); process.exitCode = 1; });

module.exports = { dibujar };
