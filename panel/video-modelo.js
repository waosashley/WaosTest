// Lo que comparten la página del editor de video (vista previa) y el bot (video final): tiempos, colores y animaciones.
// Al salir de las mismas cuentas, lo que se ve en la página es lo que sale en el video.
((raiz, crear) => { if (typeof module === 'object') module.exports = crear(); else raiz.Modelo = crear(); })(globalThis, () => {
  const FPS = 30;
  const MAX = { clips: 60, capas: 60, audios: 30, segundos: 600, claves: 40 };
  const FORMATOS = { original: 0, '9:16': 9 / 16, '4:5': 4 / 5, '3:4': 3 / 4, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 };
  const CALIDADES = [360, 480, 720, 1080];
  const TRANSICIONES = { fade: 'Fundido', dissolve: 'Disolver', fadeblack: 'A negro', fadewhite: 'A blanco', slideleft: 'Empujar ←', slideright: 'Empujar →', slideup: 'Empujar ↑', slidedown: 'Empujar ↓', wipeleft: 'Barrer ←', wiperight: 'Barrer →', wipeup: 'Barrer ↑', wipedown: 'Barrer ↓', circleopen: 'Círculo abre', circleclose: 'Círculo cierra', radial: 'Reloj', zoomin: 'Acercar', pixelize: 'Píxeles' };
  const FILTROS = { bn: 'Blanco y negro', sepia: 'Sepia', vintage: 'Vintage', calido: 'Cálido', frio: 'Frío', cine: 'Cine', rosa: 'Rosa', vivo: 'Vivo', suave: 'Suave', drama: 'Drama', noche: 'Noche', invertido: 'Negativo' };
  const VOCES = { ardilla: 'Ardilla', grave: 'Grave', robot: 'Robot', eco: 'Eco', cueva: 'Cueva', telefono: 'Teléfono', agua: 'Bajo el agua', karaoke: 'Quitar voz', saturado: 'Saturado' };
  const MOVIMIENTOS = { acerca: 'Acercar', aleja: 'Alejar', izq: 'Hacia la izquierda', der: 'Hacia la derecha', temblor: 'Temblor', latido: 'Latido' };
  const ENTRADAS = { fundido: 'Fundido', sube: 'Sube', baja: 'Baja', izq: 'Desde la izquierda', der: 'Desde la derecha', zoom: 'Crece', gira: 'Gira' };
  const BUCLES = { pulso: 'Pulso', flota: 'Flota', temblor: 'Temblor', balanceo: 'Balanceo', giro: 'Gira sin parar' };
  // nombre: [mínimo, máximo, normal]
  const AJUSTES = { brillo: [-1, 1, 0], contraste: [-1, 1, 0], sat: [-1, 1, 0], temp: [-1, 1, 0], tinte: [-1, 1, 0], tono: [-180, 180, 0], fuerza: [0, 1, 1] };
  const EFECTOS = { borroso: [0, 1, 0], nitidez: [0, 1, 0], vineta: [0, 1, 0], grano: [0, 1, 0], pixel: [0, 1, 0], glitch: [0, 1, 0] };

  /* ---- Expresiones: cada una se puede calcular aquí (v) o escribir para ffmpeg (s) ---- */
  const k = n => ({ c: n, v: () => n, s: n < 0 ? `(${+n.toFixed(5)})` : String(+n.toFixed(5)) });
  const op = (f, s) => (...a) => {
    a = a.map(x => (typeof x === 'number' ? k(x) : x));
    return a.every(x => x.c !== undefined) ? k(f(...a.map(x => x.c))) : { v: t => f(...a.map(x => x.v(t))), s: s(...a.map(x => x.s)) };
  };
  const T = { v: t => t, s: 't' };
  const mas = op((a, b) => a + b, (a, b) => `(${a}+${b})`), por = op((a, b) => a * b, (a, b) => `(${a}*${b})`), menos = op((a, b) => a - b, (a, b) => `(${a}-${b})`);
  const seno = op(Math.sin, a => `sin(${a})`), lim = op(x => Math.min(1, Math.max(0, x)), a => `clip(${a},0,1)`);
  const si = op((a, b, x, y) => (a < b ? x : y), (a, b, x, y) => `if(lt(${a},${b}),${x},${y})`);
  const suave = u => { const r = menos(1, u); return menos(1, por(r, por(r, r))); };

  // Valor de una propiedad según sus puntos de animación: [{ t, x, y, z, ang }]
  function porClaves(claves, nombre, fijo, t) {
    if (!claves?.length) return k(fijo);
    if (claves.every(c => c[nombre] === claves[0][nombre])) return k(claves[0][nombre]);
    let e = k(claves.at(-1)[nombre]);
    for (let i = claves.length - 1; i > 0; i--) {
      const a = claves[i - 1], b = claves[i];
      e = si(t, b.t, mas(a[nombre], por(b[nombre] - a[nombre], lim(por(menos(t, a.t), 1 / Math.max(0.001, b.t - a.t))))), e);
    }
    return e;
  }

  const tiempoAnim = dur => Math.min(0.5, dur / 2);
  // Posición (desde el centro, en fracciones del cuadro), tamaño y giro (radianes). t0: cuándo empieza en el tiempo de esa expresión.
  function estado(o, dur, t0 = 0) {
    const t = t0 ? menos(T, t0) : T, v = n => porClaves(o.kf, n, o[n], t);
    let x = v('x'), y = v('y'), z = v('z'), ang = por(v('ang'), Math.PI / 180);
    const u = lim(por(t, 1 / Math.max(0.001, dur)));
    const m = o.mov;
    if (m === 'acerca') z = por(z, mas(1, por(u, 0.25)));
    else if (m === 'aleja') z = por(z, menos(1.25, por(u, 0.25)));
    else if (m === 'izq' || m === 'der') { z = por(z, 1.2); x = mas(x, por(menos(0.5, u), m === 'izq' ? 0.18 : -0.18)); }
    else if (m === 'temblor') { z = por(z, 1.06); x = mas(x, por(seno(por(t, 47)), 0.012)); y = mas(y, por(seno(por(t, 61)), 0.012)); }
    else if (m === 'latido') z = por(z, mas(1.04, por(seno(por(t, 11)), 0.04)));
    const d = tiempoAnim(dur);
    for (const [cual, p] of [[o.ent, () => suave(lim(por(t, 1 / d)))], [o.sal, () => suave(lim(por(menos(dur, t), 1 / d)))]]) {
      if (!cual || cual === 'fundido') continue;
      const falta = menos(1, p());
      if (cual === 'sube') y = mas(y, por(falta, 0.3));
      else if (cual === 'baja') y = mas(y, por(falta, -0.3));
      else if (cual === 'izq') x = mas(x, por(falta, -0.5));
      else if (cual === 'der') x = mas(x, por(falta, 0.5));
      else if (cual === 'zoom') z = por(z, p());
      else if (cual === 'gira') { z = por(z, p()); ang = mas(ang, por(falta, -Math.PI)); }
    }
    if (o.bucle === 'pulso') z = por(z, mas(1, por(seno(por(t, 6)), 0.07)));
    else if (o.bucle === 'flota') y = mas(y, por(seno(por(t, 3)), 0.02));
    else if (o.bucle === 'temblor') { x = mas(x, por(seno(por(t, 47)), 0.007)); y = mas(y, por(seno(por(t, 61)), 0.007)); }
    else if (o.bucle === 'balanceo') ang = mas(ang, por(seno(por(t, 4)), 0.14));
    else if (o.bucle === 'giro') ang = mas(ang, por(t, 1.6));
    return { x, y, z, ang };
  }
  // Entrada y salida también aparecen poco a poco
  function opacidad(o, dur, t) {
    const d = tiempoAnim(dur);
    return (o.op ?? 1) * (o.ent ? Math.min(1, Math.max(0, t / d)) : 1) * (o.sal ? Math.min(1, Math.max(0, (dur - t) / d)) : 1);
  }
  const mayorZ = o => Math.max(...(o.kf?.length ? o.kf.map(c => c.z) : [o.z]), 0.01);

  /* ---- Color: todo se reduce a una matriz de 3×4 (la última columna se suma) ---- */
  const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  const tras = (b, a) => { // primero a, luego b
    const r = [];
    for (let f = 0; f < 3; f++) for (let c = 0; c < 4; c++) r.push(b[f * 4] * a[c] + b[f * 4 + 1] * a[4 + c] + b[f * 4 + 2] * a[8 + c] + (c === 3 ? b[f * 4 + 3] : 0));
    return r;
  };
  const L = [0.2126, 0.7152, 0.0722];
  const saturar = s => [0, 1, 2].flatMap(f => [...[0, 1, 2].map(c => L[c] * (1 - s) + (f === c ? s : 0)), 0]);
  const canales = (r, g, b, o = [0, 0, 0]) => [r, 0, 0, o[0], 0, g, 0, o[1], 0, 0, b, o[2]];
  const contraste = c => canales(c, c, c, Array(3).fill((1 - c) / 2));
  function girarTono(g) {
    const a = g * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [r, v, b] = L;
    return [r + c * (1 - r) - s * r, v - c * v - s * v, b - c * b + s * (1 - b), 0, r - c * r + s * 0.143, v + c * (1 - v) + s * 0.14, b - c * b - s * 0.283, 0, r - c * r - s * (1 - r), v - c * v + s * v, b + c * (1 - b) + s * b, 0];
  }
  const cadena = (...m) => m.reduce((a, b) => tras(b, a), ID);
  const MATRICES = {
    bn: saturar(0),
    sepia: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0],
    vintage: cadena(saturar(0.65), contraste(0.85), canales(1.08, 1, 0.82, [0.05, 0.03, 0.05])),
    calido: canales(1.12, 1.02, 0.85), frio: canales(0.88, 1, 1.16),
    cine: cadena(contraste(1.15), [1.08, 0.04, -0.06, 0, 0, 1, 0, 0, -0.1, 0.1, 1.02, 0.02]),
    rosa: cadena(saturar(0.9), canales(1.1, 0.92, 1.02, [0.05, 0, 0.03])),
    vivo: cadena(saturar(1.5), contraste(1.08)), suave: cadena(saturar(0.8), contraste(0.8), canales(1, 1, 1, [0.06, 0.06, 0.06])),
    drama: cadena(saturar(0.5), contraste(1.4)), noche: cadena(saturar(0.6), canales(0.55, 0.65, 0.95)),
    invertido: canales(-1, -1, -1, [1, 1, 1]),
  };
  function matriz(o) {
    const a = o.aj || {}, t = a.temp || 0, m = a.tinte || 0;
    let r = cadena(canales(1 + t * 0.25, 1 + m * -0.2, 1 - t * 0.25), saturar(1 + (a.sat || 0)), a.tono ? girarTono(a.tono) : ID, contraste(1 + (a.contraste || 0) * 0.8), canales(1, 1, 1, Array(3).fill((a.brillo || 0) * 0.5)));
    const f = MATRICES[o.filtro], q = a.fuerza ?? 1;
    if (f) r = tras(f.map((x, i) => x * q + ID[i] * (1 - q)), r);
    return r.every((x, i) => Math.abs(x - ID[i]) < 1e-4) ? null : r;
  }

  /* ---- Tiempos (en cuadros, para que imagen y sonido no se separen) ---- */
  function tiempos(clips) {
    const largo = clips.map(c => Math.max(2, Math.round((c.fin - c.ini) / c.vel * FPS)));
    let fin = 0;
    const filas = clips.map((c, i) => {
      const d = i && c.tr ? Math.max(1, Math.min(Math.round(c.tr.d * FPS), Math.floor(largo[i] / 2), Math.floor(largo[i - 1] / 2))) : 0;
      const n0 = fin - d;
      fin = n0 + largo[i];
      return { n: largo[i], n0, d, t0: n0 / FPS, t1: fin / FPS, dur: largo[i] / FPS, td: d / FPS };
    });
    return { filas, total: fin / FPS, cuadros: fin };
  }

  const par = n => Math.max(2, Math.round(n / 2) * 2);
  // Tamaño de lo que se ve de un archivo: entero, o el trozo que se recortó. rec: { x, y, w, h } en fracciones del original.
  const lados = (o, m) => { const a = m?.ancho || 1, b = m?.alto || 1; return o?.rec ? { ancho: a * o.rec.w, alto: b * o.rec.h } : { ancho: a, alto: b }; };
  function medidas(p, medios, corto) {
    const o = p.clips[0], q = medios[o?.m], m = q?.ancho && q.alto ? lados(o, q) : null;
    if (m && o.rec && Math.abs(Math.round(o.ang / 90)) % 2) [m.ancho, m.alto] = [m.alto, m.ancho]; // recortado y girado: la forma que se ve
    const r = Math.min(3, Math.max(1 / 3, FORMATOS[p.formato] || (m ? m.ancho / m.alto : 9 / 16)));
    return r >= 1 ? { W: par(corto * r), H: par(corto) } : { W: par(corto), H: par(corto / r) };
  }
  // Tamaño del clip dentro del cuadro con zoom 1
  function encajar(c, m, W, H) {
    const { ancho: a, alto: b } = lados(c, m), lado = Math.abs(Math.round(c.ang / 90)) % 2 === 1;
    const [ra, rb] = lado ? [b, a] : [a, b], e = (c.enc === 'llenar' ? Math.max : Math.min)(W / ra, H / rb);
    return { w: a * e, h: b * e };
  }

  /* ---- Lo que llega de la página se rehace campo por campo: nada pasa sin comprobar ---- */
  const n = (x, a, b, d) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d);
  const uno = (x, de) => (typeof x === 'string' && Object.hasOwn(de, x) ? x : '');
  const color = (x, d) => (/^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : d);
  const grupo = (x, reglas) => Object.fromEntries(Object.entries(reglas).map(([c, [a, b, d]]) => [c, n(x?.[c], a, b, d)]));
  const claves = (l, zMax) => (Array.isArray(l) ? l : []).slice(0, MAX.claves).map(c => ({ t: n(c?.t, 0, MAX.segundos, 0), x: n(c?.x, -2, 2, 0), y: n(c?.y, -2, 2, 0), z: n(c?.z, 0.02, zMax, 1), ang: n(c?.ang, -3600, 3600, 0) })).sort((a, b) => a.t - b.t);
  const nombre = x => String(x ?? '').replace(/[^\w-]/g, '').slice(0, 24);

  function limpiar(p, medios) {
    const lista = (l, max) => (Array.isArray(l) ? l : []).slice(0, max).filter(x => x && typeof x === 'object');
    const medio = x => (typeof x === 'string' && Object.hasOwn(medios, x) ? medios[x] : null);
    const tramo = (o, m) => {
      const tope = m.tipo === 'imagen' ? MAX.segundos : m.dur, ini = m.tipo === 'imagen' ? 0 : n(o.ini, 0, Math.max(0, tope - 0.1), 0);
      return { ini, fin: n(o.fin, ini + 0.1, Math.max(ini + 0.1, tope), Math.max(ini + 0.1, m.tipo === 'imagen' ? 3 : tope)) };
    };
    const sonido = o => ({ vol: n(o.vol, 0, 3, 1), mudo: !!o.mudo, voz: uno(o.voz, VOCES), ruido: !!o.ruido, fe: n(o.fe, 0, 10, 0), fs: n(o.fs, 0, 10, 0) });
    const imagen = o => ({ aj: grupo(o.aj, AJUSTES), fx: grupo(o.fx, EFECTOS), filtro: uno(o.filtro, FILTROS), eh: !!o.eh, ev: !!o.ev, rec: recorte(o) });
    const recorte = o => { const q = o.rec; if (!q || typeof q !== 'object') return null; const w = n(q.w, 0.05, 1, 1), h = n(q.h, 0.05, 1, 1); return w > 0.995 && h > 0.995 ? null : { x: n(q.x, 0, 1 - w, 0), y: n(q.y, 0, 1 - h, 0), w, h }; };
    const lugar = (o, zMax) => ({ x: n(o.x, -2, 2, 0), y: n(o.y, -2, 2, 0), z: n(o.z, 0.02, zMax, 1), ang: n(o.ang, -3600, 3600, 0), kf: claves(o.kf, zMax) });
    const clips = lista(p.clips, MAX.clips).flatMap(c => {
      const m = medio(c.m);
      if (!m || m.tipo === 'audio') return [];
      const tr = uno(c.tr?.t, TRANSICIONES);
      return [{ id: nombre(c.id), m: c.m, ...tramo(c, m), vel: n(c.vel, 0.1, 10, 1), enc: c.enc === 'llenar' ? 'llenar' : 'caber', ...lugar(c, 5), ...imagen(c), ...sonido(c), mov: uno(c.mov, MOVIMIENTOS), tr: tr ? { t: tr, d: n(c.tr.d, 0.1, 3, 0.5) } : null }];
    });
    const { total } = tiempos(clips);
    const capas = lista(p.capas, MAX.capas).flatMap(c => {
      const m = medio(c.m), tipo = ['texto', 'censura'].includes(c.tipo) ? c.tipo : 'medio';
      if (tipo === 'medio' && (!m || m.tipo === 'audio')) return [];
      const t0 = n(c.t0, 0, MAX.segundos, 0), base = { id: nombre(c.id), tipo, t0, t1: n(c.t1, t0 + 0.1, MAX.segundos + 1, t0 + 3), ...lugar(c, 5), op: n(c.op, 0, 1, 1), ent: uno(c.ent, ENTRADAS), sal: uno(c.sal, ENTRADAS), bucle: uno(c.bucle, BUCLES) };
      if (tipo === 'censura') return [{ ...base, z: 1, ang: 0, kf: base.kf.map(q => ({ ...q, z: 1, ang: 0 })), ent: '', sal: '', bucle: '', w: n(c.w, 0.03, 1, 0.3), h: n(c.h, 0.03, 1, 0.2), modo: ['pixel', 'borroso', 'color'].includes(c.modo) ? c.modo : 'pixel', color: color(c.color, '#000000') }];
      if (tipo === 'texto') return [{ ...base, m: m?.tipo === 'imagen' ? c.m : null, txt: String(c.txt ?? '').slice(0, 500), tam: n(c.tam, 0.02, 0.6, 0.1), color: color(c.color, '#ffffff'), fuente: String(c.fuente ?? '').replace(/[^\w ]/g, '').slice(0, 40), borde: n(c.borde, 0, 1, 0), colorB: color(c.colorB, '#000000'), fondo: n(c.fondo, 0, 1, 0), colorF: color(c.colorF, '#000000'), sombra: n(c.sombra, 0, 1, 0), alin: ['izq', 'der'].includes(c.alin) ? c.alin : 'centro' }];
      const tr = tramo(c, m), vel = n(c.vel, 0.1, 10, 1);
      if (m.tipo === 'video') base.t1 = Math.min(base.t1, t0 + (tr.fin - tr.ini) / vel);
      return [{ ...base, m: c.m, ...tr, vel, ...imagen(c), ...sonido(c), forma: ['circulo', 'redondo'].includes(c.forma) ? c.forma : '', croma: c.croma ? { c: color(c.croma.c, '#00ff00'), s: n(c.croma.s, 0.01, 0.8, 0.25), b: n(c.croma.b, 0, 0.5, 0.08) } : null }];
    });
    const audios = lista(p.audios, MAX.audios).flatMap(a => {
      const m = medio(a.m);
      return m?.audio ? [{ id: nombre(a.id), m: a.m, ...tramo(a, m), t0: n(a.t0, 0, MAX.segundos, 0), vel: n(a.vel, 0.5, 2, 1), ...sonido(a), bajar: !!a.bajar }] : [];
    });
    return { formato: Object.hasOwn(FORMATOS, p.formato) ? p.formato : 'original', fondo: { tipo: p.fondo?.tipo === 'color' ? 'color' : 'borroso', color: color(p.fondo?.color, '#000000') }, nivelar: !!p.nivelar, clips, capas, audios, total };
  }

  return { FPS, MAX, FORMATOS, CALIDADES, TRANSICIONES, FILTROS, VOCES, MOVIMIENTOS, ENTRADAS, BUCLES, AJUSTES, EFECTOS, estado, opacidad, mayorZ, matriz, tiempos, medidas, lados, encajar, limpiar, tiempoAnim };
});
