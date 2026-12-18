const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');

function findBin(names) {
  for (const n of names) {
    try {
      execFileSync(n, ['-version'], { stdio: 'ignore' });
      return n;
    } catch (e) {}
  }
  return null;
}

const FFMPEG = findBin(['ffmpeg', '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']);

// prioridadBaja: ffmpeg cede la CPU al bot (nice 19) para que no se quede pausado.
// onProgreso(segundosProcesados, duracionEntrada): se llama mientras ffmpeg trabaja.
function runFFmpeg(args, inputPath, { prioridadBaja = false, onProgreso = null, onProceso = null } = {}) {
  return new Promise((resolve, reject) => {
    if (!FFMPEG) return reject(new Error('ffmpeg no está instalado'));
    const p = spawn(FFMPEG, ['-y', ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    if (onProceso) onProceso(p);
    if (prioridadBaja) {
      try { os.setPriority(p.pid, 19); } catch (e) { console.error('[FFMPEG] No pude bajar la prioridad:', e.message); }
    }
    let err = '';
    let duracionEntrada = null;
    p.stderr.on('data', d => {
      const texto = d.toString();
      err += texto;
      if (err.length > 8000) err = err.slice(-4000);
      if (!onProgreso) return;
      if (duracionEntrada === null) {
        const dur = texto.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (dur) duracionEntrada = Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]);
      }
      const tiempos = [...texto.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      if (tiempos.length && duracionEntrada !== null) {
        const t = tiempos[tiempos.length - 1];
        onProgreso(Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]), duracionEntrada);
      }
    });
    p.on('error', reject);
    p.on('close', code => {
      if (code === 0) return resolve();
      const lineas = err.split('\n').filter(l => /error|invalid|not divisible|failed|no such|matches no/i.test(l));
      const motivo = lineas.length ? lineas.slice(-3).join(' | ') : err.slice(-500);
      reject(new Error(motivo || `ffmpeg exit ${code}`));
    });
    if (inputPath && inputPath !== '-') {
      fs.createReadStream(inputPath).on('error', reject).pipe(p.stdin);
    } else if (inputPath === '-') {
      p.stdin.end();
    }
  });
}

module.exports = { FFMPEG, runFFmpeg };
