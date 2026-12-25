// Efecto de voz robótica regulable, como grafo de filtros de ffmpeg.
const MAX = 10;

// Mezcla la voz con una copia "robotizada": sin la fase de cada ventana, el tono queda fijo en 44100/256 = 172 Hz.
// El signo alterno centra el pulso en la ventana; en el borde casi no se oiría.
// El eco de 9 ms añade el timbre metálico.
function filtroRobot(nivel) {
  if (!(nivel > 0)) return undefined;
  const k = Math.min(nivel, MAX) / MAX;
  const n = x => x.toFixed(4);
  return '[0:a]aresample=44100,aformat=channel_layouts=mono,asplit[v][b];[v]adelay=20[a];' // lo que se retrasa la copia robotizada
    + "[b]afftfilt=real='hypot(re,im)*(1-2*mod(b,2))':imag='0':win_size=1024:overlap=0.75[r];"
    + `[a][r]amix=inputs=2:normalize=0:weights='${n(Math.cos(k * Math.PI / 2))} ${n(Math.sin(k * Math.PI / 2))}',`
    + `aecho=1:1:9:${n(0.05 + 0.4 * k)},volume=${n(1 + 0.45 * k)},alimiter=limit=0.95:level=0`;
}

module.exports = { filtroRobot, MAX };
