const { spawnSync } = require('child_process');
const ff = require('./ffmpeg');

const FPS = 25;
const SAMPLE_FORMAT = 'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo';
const TRANSICIONES = ['fade', 'fadeblack', 'wipeleft', 'wiperight', 'slideleft', 'slideright', 'circleopen', 'dissolve'];

// Duración, audio y dimensiones de un archivo multimedia (leídas de la salida de ffmpeg -i)
function probar(ruta) {
  const r = spawnSync(ff.FFMPEG, ['-hide_banner', '-i', ruta]);
  const texto = String(r.stderr || '');
  const duracion = texto.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const video = texto.match(/Stream #\d+:\d+.*Video:.*?(\d{2,5})x(\d{2,5})/);
  return {
    duracion: duracion ? Number(duracion[1]) * 3600 + Number(duracion[2]) * 60 + Number(duracion[3]) : 0,
    tieneAudio: /Stream #\d+:\d+.*Audio:/.test(texto),
    ancho: video ? Number(video[1]) : null,
    alto: video ? Number(video[2]) : null,
  };
}

function cadenaAtempo(factor) {
  const partes = [];
  let r = factor;
  while (r > 2) { partes.push(2); r /= 2; }
  while (r < 0.5) { partes.push(0.5); r /= 0.5; }
  partes.push(r);
  return partes.map(x => `atempo=${x.toFixed(4)}`);
}

// Efectos aplicables a un tramo [a, b] del vídeo original. Un efecto con rango solo entra si cubre el tramo entero.
function estadoEnSegmento(efectos, a, b) {
  const e = { volumen: 1, silenciado: false, velocidad: 1, giros: 0, espejoH: false, espejoV: false, gris: false, brillo: 0, contraste: 1, saturar: 0 };
  for (const f of efectos) {
    if (f.inicio !== null && f.inicio > a) continue;
    if (f.fin !== null && b > f.fin) continue;
    switch (f.tipo) {
      case 'volumen': e.volumen = f.valor; e.silenciado = false; break;
      case 'silenciar': e.silenciado = f.valor; break;
      case 'velocidad': e.velocidad = f.valor; break;
      case 'girar': e.giros = (e.giros + f.valor) % 4; break;
      case 'espejoH': e.espejoH = !e.espejoH; break;
      case 'espejoV': e.espejoV = !e.espejoV; break;
      case 'gris': e.gris = !e.gris; break;
      case 'brillo': e.brillo = f.valor; break;
      case 'contraste': e.contraste = f.valor; break;
      case 'saturar': e.saturar = f.valor; break;
    }
  }
  return e;
}

// Tramos del vídeo original entre a0 y a1, cortados en cada inicio y fin de efecto
function baseSegmentos(a0, a1, efectos) {
  const puntos = new Set([a0, a1]);
  for (const f of efectos) {
    if (f.inicio !== null && f.inicio > a0 && f.inicio < a1) puntos.add(f.inicio);
    if (f.fin !== null && f.fin > a0 && f.fin < a1) puntos.add(f.fin);
  }
  const orden = [...puntos].sort((x, y) => x - y);
  const tramos = [];
  for (let i = 0; i + 1 < orden.length; i++) tramos.push({ a: orden[i], b: orden[i + 1] });
  return tramos;
}

// Línea de tiempo de salida: tramos del vídeo original intercalados con los clips insertados
function construirItems(estado, origen, recursos) {
  const desde = estado.ss ?? 0;
  const hasta = estado.to ?? origen.duracion;
  if (!(hasta > desde)) throw new Error('el recorte no es válido');
  const items = [];
  const agregarBase = (a0, a1) => {
    for (const { a, b } of baseSegmentos(a0, a1, estado.efectos)) {
      if (b - a <= 0.001) continue;
      const ef = estadoEnSegmento(estado.efectos, a, b);
      items.push({ tipo: 'base', a, b, ef, len: (b - a) / ef.velocidad });
    }
  };
  let cursor = desde;
  for (const ins of [...estado.insertos].sort((x, y) => x.en - y.en)) {
    if (ins.en > cursor) agregarBase(cursor, Math.min(ins.en, hasta));
    items.push({ tipo: 'clip', recurso: ins.recurso, len: ins.duracion, transicion: ins.transicion });
    cursor = Math.max(cursor, ins.modo === 'replace' ? ins.en + ins.duracion : ins.en);
  }
  if (cursor < hasta) agregarBase(cursor, hasta);
  if (!items.length) throw new Error('no queda nada del vídeo para renderizar');
  return items;
}

// Transición entre dos elementos: la del clip (si alguno lo es, prioriza el de la derecha)
function transicionEntre(prev, next) {
  if (next.tipo === 'clip' && next.transicion) return next.transicion;
  if (prev.tipo === 'clip' && prev.transicion) return prev.transicion;
  return null;
}

// Un único filter_complex: tramos y clips normalizados, concatenados por grupos, unidos con xfade/acrossfade
// y con las pistas de audio mezcladas. Todo sale en una sola pasada de codificación.
// Recursos: archivos extra (clips e audio) referenciados por índice; el vídeo base es la entrada 0.
function construirArgs(estado, origen, recursos, entrada, salida) {
  const items = construirItems(estado, origen, recursos);
  const usaCajaOriginal = items.some(it => it.tipo === 'base' && it.ef.giros % 2 === 1);
  const necesitaDimensiones = usaCajaOriginal || items.some(it => it.tipo === 'clip');
  if (necesitaDimensiones && !origen.ancho) throw new Error('no pude leer las dimensiones del vídeo');
  const W = origen.ancho ? origen.ancho - (origen.ancho % 2) : 0;
  const H = origen.alto ? origen.alto - (origen.alto % 2) : 0;
  const ajustarCaja = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1`;

  const filtros = [];
  items.forEach((it, i) => {
    if (it.tipo === 'base') {
      const { a, b, ef } = it;
      const vf = [`trim=start=${a}:end=${b}`, 'setpts=PTS-STARTPTS'];
      if (ef.giros === 1) vf.push('transpose=1');
      else if (ef.giros === 2) vf.push('transpose=1', 'transpose=1');
      else if (ef.giros === 3) vf.push('transpose=2');
      if (ef.espejoH) vf.push('hflip');
      if (ef.espejoV) vf.push('vflip');
      if (ef.gris) vf.push('hue=s=0');
      if (ef.brillo !== 0 || ef.contraste !== 1) vf.push(`eq=brightness=${ef.brillo}:contrast=${ef.contraste}`);
      if (ef.velocidad !== 1) vf.push(`setpts=PTS/${ef.velocidad}`);
      if (usaCajaOriginal) vf.push(ajustarCaja);
      vf.push(`fps=${FPS}`, 'format=yuv420p');
      filtros.push(`[0:v]${vf.join(',')}[v${i}]`);

      if (origen.tieneAudio) {
        const af = [`atrim=start=${a}:end=${b}`, 'asetpts=PTS-STARTPTS'];
        if (ef.saturar) af.push(`volume=${ef.saturar * 3}dB`, 'asoftclip=type=tanh');
        const volumen = ef.silenciado ? 0 : ef.volumen;
        if (volumen !== 1) af.push(`volume=${volumen}`);
        if (ef.velocidad !== 1) af.push(...cadenaAtempo(ef.velocidad));
        af.push(SAMPLE_FORMAT);
        filtros.push(`[0:a]${af.join(',')}[a${i}]`);
      } else {
        filtros.push(`anullsrc=channel_layout=stereo:sample_rate=44100:duration=${it.len},${SAMPLE_FORMAT}[a${i}]`);
      }
    } else {
      const recurso = recursos[it.recurso];
      const k = 1 + it.recurso;
      filtros.push(`[${k}:v]trim=duration=${it.len},setpts=PTS-STARTPTS,${ajustarCaja},fps=${FPS},format=yuv420p[v${i}]`);
      if (recurso.tipo !== 'imagen' && recurso.tieneAudio) {
        filtros.push(`[${k}:a]atrim=duration=${it.len},asetpts=PTS-STARTPTS,${SAMPLE_FORMAT}[a${i}]`);
      } else {
        filtros.push(`anullsrc=channel_layout=stereo:sample_rate=44100:duration=${it.len},${SAMPLE_FORMAT}[a${i}]`);
      }
    }
  });

  // Grupos: tramos unidos por corte; cada transición abre un grupo nuevo
  const grupos = [{ indices: [0], transicion: null }];
  for (let k = 1; k < items.length; k++) {
    const t = transicionEntre(items[k - 1], items[k]);
    if (t) grupos.push({ indices: [k], transicion: t });
    else grupos[grupos.length - 1].indices.push(k);
  }
  grupos.forEach((g, gi) => {
    const m = g.indices.length;
    const entradas = g.indices.map(i => `[v${i}][a${i}]`).join('');
    filtros.push(`${entradas}concat=n=${m}:v=1:a=1[G${gi}v][G${gi}a]`);
    g.len = g.indices.reduce((suma, i) => suma + items[i].len, 0);
  });

  let accV = 'G0v';
  let accA = 'G0a';
  let acumulado = grupos[0].len;
  for (let gi = 1; gi < grupos.length; gi++) {
    const { transicion, len } = grupos[gi];
    const d = transicion.duracion;
    if (d >= len || d >= grupos[gi - 1].len) throw new Error('la transición es más larga que el tramo');
    filtros.push(`[${accV}][G${gi}v]xfade=transition=${transicion.tipo}:duration=${d}:offset=${acumulado - d}[X${gi}v]`);
    filtros.push(`[${accA}][G${gi}a]acrossfade=d=${d}[X${gi}a]`);
    acumulado += len - d;
    accV = `X${gi}v`;
    accA = `X${gi}a`;
  }
  filtros.push(`[${accV}]null[vout]`);

  // Pistas de audio: addaudio silencia el original en ese tramo; mezclar lo superpone con su volumen
  let accAudio = accA;
  (estado.pistas || []).forEach((p, j) => {
    const dur = p.fin - p.ini;
    if (p.reemplazar) {
      filtros.push(`[${accAudio}]volume=volume=0:eval=frame:enable='between(t,${p.en},${p.en + dur})'[S${j}]`);
      accAudio = `S${j}`;
    }
    const ms = Math.round(p.en * 1000);
    filtros.push(`[${1 + p.recurso}:a]atrim=start=${p.ini}:end=${p.fin},asetpts=PTS-STARTPTS,${SAMPLE_FORMAT},adelay=${ms}:all=1,volume=${p.volumen / 100}[T${j}]`);
    filtros.push(`[${accAudio}][T${j}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[M${j}]`);
    accAudio = `M${j}`;
  });
  filtros.push(`[${accAudio}]${SAMPLE_FORMAT}[aout]`);

  const inputs = ['-i', entrada];
  for (const r of recursos) {
    if (r.tipo === 'imagen') inputs.push('-loop', '1', '-t', String(r.duracion), '-i', r.ruta);
    else inputs.push('-i', r.ruta);
  }

  return [
    ...inputs,
    '-filter_complex', filtros.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k',
    '-movflags', '+faststart', '-f', 'mp4', salida,
  ];
}

module.exports = { probar, construirArgs, TRANSICIONES };
