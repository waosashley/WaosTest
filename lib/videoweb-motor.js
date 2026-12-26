const fs = require('node:fs');
const M = require('../panel/video-modelo');

// Convierte un proyecto del editor (ya pasado por Modelo.limpiar) en los argumentos de ffmpeg.
// Aquí solo entran números, colores y nombres de listas cerradas: nunca un texto escrito por alguien.
const { FPS } = M;
const HZ = 44100;
// Solo archivos del disco y formatos normales: así un archivo preparado (una lista .m3u8, por ejemplo) no puede leer otros ni salir a internet
const SEGURO = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv,asf,gif,mp3,aac,ogg,wav,flac,amr,png_pipe,jpeg_pipe,image2'];
const COLOR = 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv';
const aYuv = f => `scale=out_color_matrix=bt709:out_range=tv,format=${f},${COLOR}`;
const HDR = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p';
// Los videos que no dicen su tabla de color se leen como los leen los móviles: BT.709 si son HD y BT.601 si no
const leido = m => (m.matriz ? [`setparams=colorspace=${m.matriz}`] : []);
const num = x => String(+x.toFixed(4));
const par = x => Math.max(2, Math.round(x / 2) * 2);
const hex = c => `0x${c.slice(1)}`;

const VOZ = {
  ardilla: ['asetrate=66150', `aresample=${HZ}`, 'atempo=0.6667'],
  grave: ['asetrate=33075', `aresample=${HZ}`, 'atempo=1.3333'],
  robot: ["afftfilt=real='hypot(re,im)':imag='0':win_size=512:overlap=0.75"],
  eco: ['aecho=0.8:0.85:220|440:0.45|0.25'],
  cueva: ['aecho=0.8:0.8:60|97|143|210:0.5|0.4|0.3|0.2'],
  telefono: ['highpass=f=400', 'lowpass=f=3000', 'volume=1.6'],
  agua: ['lowpass=f=450', 'volume=1.8'],
  karaoke: ['pan=stereo|c0=0.7*c0-0.7*c1|c1=0.7*c1-0.7*c0'],
  saturado: ['volume=30dB', 'asoftclip=type=tanh', 'volume=0.8'],
};
function atempo(v) {
  const r = [];
  while (v > 2) { r.push('atempo=2'); v /= 2; }
  while (v < 0.5) { r.push('atempo=0.5'); v *= 2; }
  return Math.abs(v - 1) > 1e-4 ? [...r, `atempo=${v.toFixed(5)}`] : r;
}
const FORMATO = `aresample=${HZ},aformat=sample_fmts=fltp:sample_rates=${HZ}:channel_layouts=stereo`;

// Sonido de un clip, una capa o una pista, con su duración exacta
function sonido(o, dur) {
  const f = [FORMATO, 'asetpts=PTS-STARTPTS'];
  if (o.ruido) f.push('afftdn=nr=24:nf=-32');
  f.push(...atempo(o.vel), ...(VOZ[o.voz] || []));
  if (o.voz) f.push(FORMATO);
  if (o.vol !== 1) f.push(`volume=${num(o.vol)}`);
  f.push('apad', `atrim=end=${dur.toFixed(5)}`);
  if (o.fe) f.push(`afade=t=in:d=${num(Math.min(o.fe, dur))}`);
  if (o.fs) f.push(`afade=t=out:st=${num(Math.max(0, dur - o.fs))}:d=${num(Math.min(o.fs, dur))}`);
  return f.join(',');
}

// Tabla de color con la misma matriz que usa la vista previa
function cubo(m) {
  const N = 33, filas = [`LUT_3D_SIZE ${N}`], c = x => Math.min(1, Math.max(0, x)).toFixed(5);
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const [x, y, z] = [r, g, b].map(q => q / (N - 1));
    filas.push([0, 4, 8].map(f => c(m[f] * x + m[f + 1] * y + m[f + 2] * z + m[f + 3])).join(' '));
  }
  return filas.join('\n');
}

// carpeta: donde se dejan los archivos de apoyo. medios: id -> { tipo, ruta, ancho, alto, dur, audio, hdr }
function construir(p, medios, { corto = 720, tipo = 'video', carpeta, salida, mascaras = {}, subs = null }) {
  if (!p.clips.length) throw new Error('no hay ningún clip');
  const { W, H } = M.medidas(p, medios, corto), { filas, total, cuadros } = M.tiempos(p.clips);
  const entradas = [], g = [], conImagen = tipo === 'video';
  let nEnt = 0, nEt = 0;
  const et = () => `e${nEt++}`;
  const entrada = (o, m) => {
    if (m.anim) entradas.push('-stream_loop', '-1', '-t', num(total + 1));
    else if (m.tipo !== 'imagen') entradas.push('-ss', num(o.ini), '-t', num(o.fin - o.ini));
    entradas.push(...SEGURO, '-i', m.ruta);
    return nEnt++;
  };
  const cubos = new Map();
  const lut = o => {
    const m = M.matriz(o);
    if (!m) return [];
    const k = m.join();
    if (!cubos.has(k)) { const f = `${carpeta}/color${cubos.size}.cube`; fs.writeFileSync(f, cubo(m)); cubos.set(k, f); }
    return [`lut3d=file=${cubos.get(k)}`];
  };
  const efectos = (o, w, h) => {
    const { fx } = o, s = Math.min(w, h), f = [];
    if (fx.pixel) { const l = Math.max(2, Math.round(s * fx.pixel * 0.08)); f.push(`scale=${Math.max(2, Math.round(w / l))}:${Math.max(2, Math.round(h / l))}:flags=area`, `scale=${w}:${h}:flags=neighbor`); }
    if (fx.borroso) f.push(`gblur=sigma=${num(Math.max(0.3, fx.borroso * s * 0.03))}`);
    if (fx.nitidez) f.push(`unsharp=5:5:${num(fx.nitidez * 2)}:5:5:0`);
    if (fx.glitch) { const d = Math.max(1, Math.round(fx.glitch * w * 0.02)); f.push(`rgbashift=rh=${-d}:bh=${d}`); }
    f.push(...lut(o));
    if (fx.grano) f.push(`noise=alls=${Math.round(fx.grano * 45)}:allf=t`);
    if (fx.vineta) f.push(`vignette=a=${num(fx.vineta * 1.1)}`);
    return f;
  };
  // Imagen fija -> video de n cuadros; video -> exactamente n cuadros
  const largo = (m, n) => (m.tipo === 'imagen' && !m.anim ? [`loop=loop=-1:size=1:start=0`, `setpts=N/${FPS}/TB`, `fps=${FPS}`] : []).concat(`tpad=stop_mode=clone:stop=-1`, `trim=end_frame=${n}`);
  const inicio = (o, m) => (m.anim ? [`setpts=N/${m.anim.fps}/TB`, `fps=${FPS}`] : m.tipo === 'imagen' ? [] : [...(m.hdr ? [HDR] : leido(m)), `setpts=(PTS-STARTPTS)/${num(o.vel)}`, `fps=${FPS}`].filter(Boolean));
  const recortar = o => (o.rec ? [`crop=w='max(2,iw*${num(o.rec.w)})':h='max(2,ih*${num(o.rec.h)})':x='iw*${num(o.rec.x)}':y='ih*${num(o.rec.y)}'`] : []);
  const espejos = o => [o.eh && 'hflip', o.ev && 'vflip'].filter(Boolean);
  // Giro y tamaño según la animación. Devuelve los filtros que van antes y después de repetir la imagen.
  const mover = (e, w, h, escala) => {
    const antes = [], despues = [], z = e.z.c === undefined ? e.z : null, a = e.ang.c;
    if (a === undefined) despues.push(`rotate=a='${e.ang.s}':ow='hypot(iw,ih)':oh='hypot(iw,ih)':c=black@0`);
    else {
      const v = ((Math.round(a * 180 / Math.PI * 100) / 100) % 360 + 360) % 360;
      if (v === 90) antes.push('transpose=1'); else if (v === 270) antes.push('transpose=2'); else if (v === 180) antes.push('hflip', 'vflip');
      else if (v) antes.push('format=rgba', `rotate=a=${num(a)}:ow='rotw(${num(a)})':oh='roth(${num(a)})':c=black@0`);
    }
    if (z) despues.push(`scale=w='max(2,iw*${z.s}/${num(escala)})':h='max(2,ih*${z.s}/${num(escala)})':eval=frame:out_color_matrix=bt709:out_range=tv`); // tiene que ser el último: otro scale detrás fijaría el tamaño
    else despues.push('scale=out_color_matrix=bt709:out_range=tv');
    despues.push('format=yuva420p');
    return { antes, despues };
  };
  const sitio = e => `x='${W / 2}+${W}*${e.x.s}-w/2':y='${H / 2}+${H}*${e.y.s}-h/2'`;

  let v = '', a = '';
  p.clips.forEach((c, i) => {
    const m = medios[c.m], { n, dur, td } = filas[i], k = entrada(c, m);
    if (conImagen) {
      const e = M.estado(c, dur), base = M.encajar(c, m, W, H), escala = Math.min(1.5, e.z.c ?? M.mayorZ(c));
      const w = par(base.w * escala), h = par(base.h * escala), fijo = e.z.c !== undefined && e.x.c !== undefined && e.y.c !== undefined && e.ang.c !== undefined;
      const { antes, despues } = mover(e, w, h, escala);
      if (e.z.c > escala) antes.push(`scale=iw*${num(e.z.c / escala)}:-2`);
      const vuelta = fijo && Math.abs(Math.round(e.ang.c / Math.PI * 2)) % 2 === 1;
      const recto = fijo && (e.ang.c === 0 || antes.every(f => !f.startsWith('rotate') && !f.startsWith('format')));
      const llena = recto && !m.alfa && e.x.c === 0 && e.y.c === 0 && Math.abs((vuelta ? h : w) - W) <= 2 && Math.abs((vuelta ? w : h) - H) <= 2;
      const pre = [...inicio(c, m), ...recortar(c), `scale=${w}:${h}:out_color_matrix=bt709:out_range=tv`, 'setsar=1', ...espejos(c), ...efectos(c, w, h)];
      const s = `v${i}`;
      if (llena) g.push(`[${k}:v]${[...pre, ...antes, `scale=${W}:${H}`, ...largo(m, n), aYuv('yuv420p'), 'setsar=1', `settb=1/${FPS}`].join(',')}[${s}]`);
      else {
        const f = et(), fondo = et(), borroso = p.fondo.tipo === 'borroso';
        if (borroso) {
          const b = et(), chico = [par(W / 12), par(H / 12)];
          g.push(`[${k}:v]${[...pre, ...largo(m, n)].join(',')},split[${f}][${b}]`);
          g.push(`[${b}]scale=${chico[0]}:${chico[1]}:force_original_aspect_ratio=increase,crop=${chico[0]}:${chico[1]},gblur=sigma=${num(Math.min(...chico) * 0.07)},scale=${W}:${H},colorchannelmixer=rr=0.906:gg=0.906:bb=0.906,${aYuv('yuv420p')},setsar=1[${fondo}]`);
        } else {
          g.push(`[${k}:v]${[...pre, ...largo(m, n)].join(',')}[${f}]`);
          g.push(`color=c=${hex(p.fondo.color)}:s=${W}x${H}:r=${FPS},trim=end_frame=${n},${aYuv('yuv420p')},setsar=1[${fondo}]`);
        }
        const q = et();
        g.push(`[${f}]${['format=rgba', ...antes, ...despues].join(',')}[${q}]`);
        g.push(`[${fondo}][${q}]overlay=${sitio(e)}:eval=frame:eof_action=repeat,trim=end_frame=${n},setpts=PTS-STARTPTS,format=yuv420p,${COLOR},settb=1/${FPS}[${s}]`);
      }
    }
    const muda = c.mudo || !m.audio;
    g.push(muda ? `anullsrc=channel_layout=stereo:sample_rate=${HZ},atrim=end=${dur.toFixed(5)},${FORMATO}[a${i}]` : `[${k}:a:0]${sonido(c, dur)},asetpts=N/SR/TB[a${i}]`);
    if (!i) { v = 'v0'; a = 'a0'; return; }
    const nv = et(), na = et();
    if (td) {
      if (conImagen) g.push(`[${v}][v${i}]xfade=transition=${c.tr.t}:duration=${td.toFixed(5)}:offset=${filas[i].t0.toFixed(5)},settb=1/${FPS}[${nv}]`);
      g.push(`[${a}][a${i}]acrossfade=d=${td.toFixed(5)}:c1=tri:c2=tri[${na}]`);
    } else {
      if (conImagen) g.push(`[${v}][v${i}]concat=n=2:v=1:a=0,settb=1/${FPS}[${nv}]`);
      g.push(`[${a}][a${i}]concat=n=2:v=0:a=1[${na}]`);
    }
    v = nv; a = na;
  });

  const pistas = [];
  for (const c of p.capas) {
    const t0 = c.t0, t1 = Math.min(c.t1, total), dur = c.t1 - c.t0;
    if (t1 - t0 < 0.03) continue;
    const cuando = `enable='between(t,${num(t0)},${num(t1 - 0.001)})'`, e = M.estado(c, dur, t0), s = et();
    if (c.tipo === 'censura') {
      if (!conImagen) continue;
      const w = par(c.w * W), h = par(c.h * H), x = `'min(max(0,${W / 2}+${W}*${e.x.s}-${w / 2}),${W - w})'`, y = `'min(max(0,${H / 2}+${H}*${e.y.s}-${h / 2}),${H - h})'`;
      const [b1, b2, q] = [et(), et(), et()], l = Math.max(4, Math.round(Math.min(W, H) / 28));
      const tapa = c.modo === 'color' ? `drawbox=color=${hex(c.color)}:t=fill` : c.modo === 'borroso' ? `gblur=sigma=${num(Math.min(W, H) * 0.035)}` : `scale=${Math.max(2, Math.round(w / l))}:${Math.max(2, Math.round(h / l))}:flags=area,scale=${w}:${h}:flags=neighbor`;
      g.push(`[${v}]split[${b1}][${b2}]`, `[${b2}]crop=${w}:${h}:${x}:${y},${tapa}[${q}]`, `[${b1}][${q}]overlay=x=${x}:y=${y}:eval=frame:${cuando}[${s}]`);
      v = s;
      continue;
    }
    const m = medios[c.m];
    if (!m || (!conImagen && (c.mudo || !m.audio))) continue;
    const k = entrada(c.tipo === 'texto' ? { ini: 0, fin: 1 } : c, m), texto = c.tipo === 'texto';
    if (conImagen) {
      const mayor = M.mayorZ(c), n = Math.max(1, Math.round((t1 - t0) * FPS));
      // El texto ya viene dibujado a su tamaño más grande
      const w = texto ? m.ancho : par(Math.min(2 * W, W * mayor)), de = M.lados(texto ? null : c, m), h = texto ? m.alto : par(w * de.alto / de.ancho), escala = texto ? mayor : w / W;
      const { antes, despues } = mover(e, w, h, escala);
      let q = et();
      const pre = [...inicio(texto ? { vel: 1 } : c, m), ...(texto ? [] : [...recortar(c), `scale=${w}:${h}`, ...espejos(c)])];
      if (!texto && c.croma) pre.push(`format=rgba`, `colorkey=${hex(c.croma.c)}:${num(c.croma.s)}:${num(c.croma.b)}`);
      pre.push('format=rgba');
      if (!texto) pre.push(...efectos(c, w, h).flatMap(f => (f.startsWith('vignette') ? [] : [f])), 'format=rgba');
      if (c.forma) {
        const [c1, c2, al, mk, am] = [et(), et(), et(), et(), et()], f = mascaras.crear(w, h, c.forma);
        entradas.push('-i', f);
        const j = nEnt++;
        g.push(`[${k}:v]${pre.join(',')},split[${c1}][${c2}]`, `[${c2}]alphaextract[${al}]`, `[${j}:v]format=gray,loop=loop=-1:size=1,setpts=N/${FPS}/TB[${mk}]`, `[${al}][${mk}]blend=all_mode=multiply:shortest=1[${am}]`);
        g.push(`[${c1}][${am}]alphamerge[${q}]`);
      } else g.push(`[${k}:v]${pre.join(',')}[${q}]`);
      const r = et(), d = num(M.tiempoAnim(dur)), post = [...antes, ...largo(m, n), `setpts=PTS-STARTPTS+${num(t0)}/TB`];
      if (c.op < 1) post.push(`colorchannelmixer=aa=${num(c.op)}`);
      if (c.ent) post.push(`fade=t=in:st=${num(t0)}:d=${d}:alpha=1`);
      if (c.sal) post.push(`fade=t=out:st=${num(c.t1 - M.tiempoAnim(dur))}:d=${d}:alpha=1`);
      g.push(`[${q}]${[...post, ...despues].join(',')}[${r}]`);
      g.push(`[${v}][${r}]overlay=${sitio(e)}:eval=frame:eof_action=pass:${cuando}[${s}]`);
      v = s;
    }
    if (!texto && m.audio && !c.mudo) pistas.push({ k, o: c, t0, dur: t1 - t0 });
  }
  if (conImagen && subs) { // van encima de todo
    entradas.push('-i', subs.ruta);
    const q = et(), s = et(), n = nEnt++;
    g.push(`[${n}:v:0][${n}:v:1]alphamerge,format=yuva420p[${q}]`, `[${v}][${q}]overlay=0:${subs.y}:eof_action=pass[${s}]`);
    v = s;
  }
  for (const x of p.audios) {
    const dur = Math.min((x.fin - x.ini) / x.vel, total - x.t0);
    if (dur > 0.03 && !x.mudo) pistas.push({ k: entrada(x, medios[x.m]), o: x, t0: x.t0, dur, bajar: x.bajar });
  }
  const bajan = pistas.filter(x => x.bajar), mezcla = [];
  if (bajan.length) {
    const cs = bajan.map(et), b = et();
    g.push(`[${a}]asplit=${bajan.length + 1}[${b}]${cs.map(c => `[${c}]`).join('')}`);
    a = b;
    bajan.forEach((x, i) => { x.guia = cs[i]; });
  }
  for (const x of pistas) {
    let q = et();
    // Silencio de verdad delante. Con adelay, el sonido se iba al inicio si llevaba velocidad, voz o venía recortado.
    const antes = Math.round(x.t0 * HZ), s = et(), h = et();
    if (antes) g.push(`anullsrc=channel_layout=stereo:sample_rate=${HZ},atrim=end_sample=${antes},${FORMATO}[${h}]`);
    g.push(`[${x.k}:a:0]${sonido(x.o, x.dur)},asetpts=N/SR/TB[${s}]`);
    g.push(`${antes ? `[${h}][${s}]concat=n=2:v=0:a=1` : `[${s}]anull`},apad,atrim=end=${total.toFixed(5)}[${q}]`);
    if (x.guia) { const r = et(); g.push(`[${q}][${x.guia}]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=450[${r}]`); q = r; }
    mezcla.push(q);
  }
  g.push(`${mezcla.length ? `[${a}]${mezcla.map(q => `[${q}]`).join('')}amix=inputs=${mezcla.length + 1}:duration=first:dropout_transition=0:normalize=0` : `[${a}]anull`}${p.nivelar ? ',loudnorm=I=-15:TP=-1.5' : ''},${FORMATO},alimiter=limit=0.96:level=0[son]`);
  if (conImagen) g.push(`[${v}]format=yuv420p,trim=end_frame=${cuadros},${COLOR}[img]`);

  const guion = `${carpeta}/filtros.txt`;
  fs.writeFileSync(guion, g.join(';\n'));
  const kbps = { 360: 900, 480: 1600, 720: 3500, 1080: 7000 }[corto] || 3500;
  return {
    args: [...entradas, '-/filter_complex', guion,
      ...(conImagen ? ['-map', '[img]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', corto >= 720 ? '22' : '24', '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', 'yuv420p', '-r', String(FPS)] : []),
      '-map', '[son]', ...(conImagen ? ['-c:a', 'aac', '-b:a', '128k'] : ['-c:a', 'libmp3lame', '-b:a', '192k']),
      '-map_metadata', '-1', '-t', total.toFixed(4), ...(conImagen ? ['-movflags', '+faststart', '-f', 'mp4'] : ['-f', 'mp3']), salida],
    W, H, total,
  };
}

module.exports = { construir, leido, aYuv, SEGURO, HDR, FPS };
