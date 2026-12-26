// Subtítulos animados. Este mismo código los dibuja en la página (vista previa) y en el bot (video final), así salen iguales.
((raiz, crear) => { if (typeof module === 'object') module.exports = crear(); else raiz.Subs = crear(); })(globalThis, () => {
  const MAX = { frases: 1200, palabras: 14, letras: 60, segundos: 600 };
  // n: nombre · f: letra · c: color · a: color de la palabra que suena · k: tamaño · may: mayúsculas · borde/bc · sombra
  // entra: cómo llega cada palabra al decirse · uno: una palabra a la vez · fondo: caja de toda la frase · act: qué hace la que suena
  const ESTILOS = {
    clasico: { n: 'Clásico', f: 'Poppins', c: '#ffffff', a: '#ffffff', borde: 0.16, sombra: 1 },
    resalta: { n: 'Resaltado', f: 'Poppins', c: '#ffffff', a: '#ffe14a', borde: 0.17, sombra: 1, act: 'crece' },
    karaoke: { n: 'Karaoke', f: 'Nunito', c: '#ffffff', a: '#ff5fa8', borde: 0.18, llena: 1 },
    caja: { n: 'Caja', f: 'Poppins', c: '#ffffff', a: '#7c3aed', borde: 0.1, act: 'caja' },
    viral: { n: 'Viral', f: 'Anton', c: '#ffffff', a: '#3dff5a', k: 1.15, may: 1, borde: 0.2, sombra: 1, entra: 'pop', act: 'crece' },
    golpe: { n: 'Una por una', f: 'Anton', c: '#ffffff', a: '#ffffff', k: 1.75, may: 1, borde: 0.16, sombra: 1, uno: 1, entra: 'golpe' },
    rebote: { n: 'Rebote', f: 'Fredoka', c: '#ffffff', a: '#ffffff', k: 1.08, borde: 0.18, entra: 'pop' },
    ola: { n: 'Salto', f: 'Fredoka', c: '#ffffff', a: '#5ce1ff', k: 1.05, borde: 0.18, act: 'salta' },
    sube: { n: 'Sube', f: 'Poppins', c: '#ffffff', a: '#ffffff', borde: 0.12, sombra: 1, entra: 'sube' },
    giro: { n: 'Giro', f: 'Bangers', c: '#ffffff', a: '#ffb02e', k: 1.15, borde: 0.18, entra: 'gira' },
    maquina: { n: 'Máquina', f: 'Special Elite', c: '#ffffff', a: '#ffffff', k: 0.95, fondo: '#000000b8', letra: 1 },
    neon: { n: 'Neón', f: 'Pacifico', c: '#ffffff', a: '#ff2fd6', neon: 1 },
    burbuja: { n: 'Burbuja', f: 'Nunito', c: '#3a1530', a: '#ff3d8b', fondo: '#ffffffee', act: 'color' },
    podcast: { n: 'Podcast', f: 'Poppins', c: '#ffffff', a: '#ffffff', sombra: 1, apaga: 0.42 },
    marcador: { n: 'Marcador', f: 'Caveat', c: '#ffffff', a: '#ffe14a', k: 1.35, borde: 0.1, sombra: 1, act: 'raya' },
    temblor: { n: 'Temblor', f: 'Bangers', c: '#ffffff', a: '#ff3b3b', k: 1.15, may: 1, borde: 0.2, act: 'tiembla' },
    relieve: { n: '3D', f: 'Bangers', c: '#ffe34d', a: '#ffffff', k: 1.2, may: 1, borde: 0.08, relieve: '#e6007e', entra: 'pop' },
    arcoiris: { n: 'Arcoíris', f: 'Fredoka', c: '#ffffff', a: '#ffffff', k: 1.08, borde: 0.2, colores: ['#ff6b6b', '#ffb84d', '#ffe75e', '#63e58a', '#5cc8ff', '#c08bff'], entra: 'pop' },
    dulce: { n: 'Dulce', f: 'Lobster', c: '#ffffff', a: '#ff86c0', k: 1.12, borde: 0.2, bc: '#ffffff', grad: 1, entra: 'pop' },
    cine: { n: 'Cine', f: 'Playfair Display', c: '#fff6e0', a: '#fff6e0', k: 0.85, sombra: 1, entra: 'fundido' },
    pixel: { n: 'Pixel', f: 'Press Start 2P', c: '#ffffff', a: '#4dff88', k: 0.62, may: 1, borde: 0.2, act: 'color' },
    noticia: { n: 'Noticia', f: 'Bebas Neue', c: '#ffffff', a: '#e11d2e', k: 1.1, may: 1, fondoA: 1 },
    terror: { n: 'Terror', f: 'Creepster', c: '#ff2a2a', a: '#ffffff', k: 1.2, borde: 0.12, sombra: 1, entra: 'fundido', act: 'tiembla' },
  };
  const LETRAS = ['Nunito', 'Fredoka', 'Poppins', 'Anton', 'Bebas Neue', 'Bangers', 'Pacifico', 'Lobster', 'Caveat', 'Permanent Marker', 'Playfair Display', 'Press Start 2P', 'Special Elite', 'Creepster'];
  const PESO = { Nunito: 800, Fredoka: 600, Poppins: 700, Caveat: 700, 'Playfair Display': 800 };
  const LARGOS = { 1: 'Una', 3: 'Pocas', 5: 'Normal', 8: 'Muchas' };
  const lim = (x, a, b) => Math.min(b, Math.max(a, x)), num = (x, a, b, d) => (typeof x === 'number' && Number.isFinite(x) ? lim(x, a, b) : d);
  const color = x => (/^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : '');
  const SALE = 0.12, LLEGA = 0.26;

  const nuevos = (frases = []) => ({ estilo: 'resalta', tam: 0.085, y: 0.24, color: '', activo: '', fuente: '', mayus: false, largo: 3, frases });

  function limpiar(s) {
    if (!s || typeof s !== 'object' || !Array.isArray(s.frases)) return null;
    let antes = 0;
    const frases = s.frases.slice(0, MAX.frases).filter(f => f && Array.isArray(f.p)).map(f => {
      const t0 = num(f.t0, 0, MAX.segundos, 0), t1 = num(f.t1, t0 + 0.05, MAX.segundos + 5, t0 + 1); let a = t0;
      const p = f.p.slice(0, MAX.palabras).filter(w => typeof w?.w === 'string' && w.w.trim()).map(w => { a = num(w.a, a, t1, a); return { w: w.w.replace(/\s+/g, ' ').trim().slice(0, MAX.letras), a, b: num(w.b, a, t1, t1), ...(w.f && { f: 1 }) }; });
      return { t0, t1, p };
    }).filter(f => f.p.length).sort((a, b) => a.t0 - b.t0).filter(f => { f.t0 = Math.max(f.t0, antes); antes = f.t1; return f.t1 - f.t0 > 0.03; });
    if (!frases.length) return null;
    return { estilo: Object.hasOwn(ESTILOS, s.estilo) ? s.estilo : 'resalta', tam: num(s.tam, 0.03, 0.2, 0.075), y: num(s.y, -0.46, 0.46, 0.24), color: color(s.color), activo: color(s.activo), fuente: LETRAS.includes(s.fuente) ? s.fuente : '', mayus: !!s.mayus, largo: LARGOS[s.largo] ? +s.largo : 3, frases };
  }

  // Palabras sueltas -> frases cortas: se corta al acabar una oración, en las pausas y al llegar al largo elegido
  function agrupar(palabras, largo = 3) {
    const frases = []; let f = null;
    palabras.forEach((w, i) => {
      const sig = palabras[i + 1];
      (f ||= { p: [] }).p.push(w);
      const letras = f.p.reduce((s, x) => s + x.w.length + 1, 0);
      if (!sig || w.f || f.p.length >= largo || sig.a - w.b > 0.55 || letras + sig.w.length > 34) { frases.push(f); f = null; }
    });
    return frases.map((q, i) => { const t0 = q.p[0].a, sig = frases[i + 1]?.p[0].a ?? Infinity; return { t0, t1: Math.max(t0 + 0.06, Math.min(sig, Math.max(q.p.at(-1).b, t0 + 0.3) + 0.35)), p: q.p }; });
  }
  // Un texto escrito a mano se reparte en el tiempo según lo largo de cada palabra; si no cambia el número de palabras, conserva sus tiempos
  function repartir(texto, t0, t1, antes = []) {
    const ws = texto.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).slice(0, MAX.palabras);
    if (ws.length === antes.length) return ws.map((w, i) => ({ ...antes[i], w }));
    const total = ws.reduce((s, w) => s + w.length + 1, 0), fin = antes.length ? antes.at(-1).b : t1; let a = t0;
    return ws.map(w => { const b = a + (fin - t0) * (w.length + 1) / total, r = { w, a, b }; a = b; return r; });
  }

  /* ---- Dibujo ---- */
  let cache = new WeakMap();
  const olvidar = () => { cache = new WeakMap(); };
  const aspecto = s => { const e = ESTILOS[s.estilo] || ESTILOS.resalta; return { ...e, f: s.fuente || e.f, c: s.color || e.c, a: s.activo || e.a, may: s.mayus || e.may, colores: s.color ? null : e.colores }; };
  // Reparte las palabras en renglones, con las posiciones medidas desde el centro
  function acomodar(x, f, s, e, W) {
    const clave = [s.estilo, s.tam, e.f, e.may, W].join('|'), g = cache.get(f.p); if (g?.clave === clave) return g;
    let px = s.tam * (e.k || 1) * W; const tope = W * (e.fondo || e.fondoA ? 0.82 : 0.9), txt = f.p.map(w => { const q = e.may ? w.w.toUpperCase() : w.w; return e.f === 'Press Start 2P' ? q.replace(/[ÁÉÍÓÚ]/g, l => l.normalize('NFD')[0]) : q; }), // esa letra no trae mayúsculas con tilde
       letra = n => `${PESO[e.f] || 400} ${n}px "${e.f}", "Noto Color Emoji", system-ui, sans-serif`;
    x.font = letra(px); const mayor = Math.max(...txt.map(q => x.measureText(q).width)); if (mayor > tope) { px *= tope / mayor; x.font = letra(px); }
    const hueco = px * (e.act === 'caja' ? 0.42 : e.act === 'crece' || e.act === 'tiembla' ? 0.4 : 0.32), an = txt.map(q => x.measureText(q).width), filas = []; let fila = null;
    an.forEach((w, i) => { if (e.uno || !fila || fila.w + hueco + w > tope) filas.push(fila = { w, l: [i] }); else { fila.w += hueco + w; fila.l.push(i); } });
    const paso = px * 1.22, pos = []; filas.forEach((q, j) => { let X = -q.w / 2; for (const i of q.l) { pos[i] = { x: X + an[i] / 2, y: e.uno ? 0 : (j - (filas.length - 1) / 2) * paso, w: an[i] }; X += an[i] + hueco; } });
    const r = { clave, px, letra: letra(px), txt, pos, filas, paso, ancho: Math.max(...filas.map(q => q.w)), alto: e.uno ? paso : filas.length * paso }; cache.set(f.p, r); return r;
  }
  const rebota = u => { const q = lim(u, 0, 1) - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; }, frena = u => 1 - (1 - lim(u, 0, 1)) ** 3;
  const redondo = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, Math.min(r, w / 2, h / 2)); };
  const cual = (s, tt) => { let a = 0, b = s.frases.length - 1; while (a <= b) { const m = (a + b) >> 1, f = s.frases[m]; if (tt < f.t0) b = m - 1; else if (tt >= f.t1) a = m + 1; else return m; } return -1; };

  function palabra(x, e, m, i, est, W, tt) {
    const { px } = m, txt = m.txt[i], p = m.pos[i], { u, suena, dicha, avance } = est;
    let esc = 1, dy = 0, dx = 0, ang = 0, op = 1; const v = u / LLEGA;
    if (e.entra) { if (!dicha) return; if (e.entra === 'pop') esc = Math.max(0.01, rebota(v)); else if (e.entra === 'golpe') { esc = 1 + 0.7 * (1 - frena(v * 1.6)); op = lim(v * 4, 0, 1); } else if (e.entra === 'sube') { dy = px * 0.7 * (1 - frena(v)); op = lim(v * 1.5, 0, 1); } else if (e.entra === 'gira') { ang = -0.9 * (1 - rebota(v)); esc = Math.max(0.01, frena(v * 1.4)); } else op = lim(v, 0, 1); }
    if (e.apaga) op *= suena ? 1 : dicha ? lim(1 - (u - est.dura) * 3, e.apaga, 1) : e.apaga;
    if (suena) { if (e.act === 'crece') esc *= 1 + 0.12 * frena(u / 0.12); else if (e.act === 'salta') dy -= px * 0.3 * Math.sin(Math.PI * lim(u / 0.3, 0, 1)); else if (e.act === 'tiembla') { dx = Math.sin(tt * 71) * px * 0.035; dy = Math.cos(tt * 83) * px * 0.035; ang = Math.sin(tt * 57) * 0.03; esc *= 1.08; } }
    if (op <= 0.003) return;
    const viva = suena && ['crece', 'color', 'salta', 'tiembla'].includes(e.act), base = e.colores ? e.colores[(est.n) % e.colores.length] : e.c, tinta = viva ? e.a : base;
    x.save(); x.translate(p.x + dx, p.y + dy); x.rotate(ang); x.scale(esc, esc); x.globalAlpha *= op; x.font = m.letra; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.miterLimit = 2;
    const Y = px * 0.03; let pinta = tinta;
    if (e.act === 'caja' && suena) { const q = 0.85 + 0.15 * rebota(u / 0.16); x.save(); x.scale(q, q); x.fillStyle = e.a; redondo(x, -p.w / 2 - px * 0.17, -px * 0.6, p.w + px * 0.34, px * 1.2, px * 0.22); x.fill(); x.restore(); }
    if (e.act === 'raya' && dicha) { x.fillStyle = e.a; x.globalAlpha *= 0.95; redondo(x, -p.w / 2 - px * 0.05, px * 0.36, (p.w + px * 0.1) * frena(u / 0.22), px * 0.13, px * 0.06); x.fill(); }
    if (e.grad) { pinta = x.createLinearGradient(0, -px * 0.45, 0, px * 0.45); pinta.addColorStop(0, e.a); pinta.addColorStop(1, '#e0357f'); }
    if (e.relieve) { x.fillStyle = x.strokeStyle = e.relieve; x.lineWidth = px * 0.1; for (let j = 5; j > 0; j--) { x.strokeText(txt, j * px * 0.018, Y + j * px * 0.022); x.fillText(txt, j * px * 0.018, Y + j * px * 0.022); } }
    if (e.neon) { x.shadowColor = e.a; const pulso = 0.85 + 0.15 * Math.sin(tt * 7); for (const b of [0.55, 0.28, 0.12]) { x.shadowBlur = px * b * pulso; x.fillStyle = e.a; x.fillText(txt, 0, Y); } x.shadowBlur = 0; x.shadowColor = 'transparent'; }
    if (e.sombra) { x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = px * 0.14; x.shadowOffsetY = px * 0.05; }
    if (e.borde) { x.strokeStyle = e.bc || '#000000'; x.lineWidth = px * e.borde; x.strokeText(txt, 0, Y); x.shadowColor = 'transparent'; }
    x.fillStyle = pinta;
    if (e.letra) { const l = [...txt], n = Math.round(l.length * lim(avance * 1.15, 0, 1)); x.textAlign = 'left'; x.fillText(l.slice(0, n).join(''), -p.w / 2, Y); } else x.fillText(txt, 0, Y);
    x.shadowColor = 'transparent';
    if (e.llena && avance > 0) { x.beginPath(); x.rect(-p.w / 2 - px * 0.1, -px, (p.w + px * 0.2) * avance, px * 2); x.clip(); x.fillStyle = e.a; x.fillText(txt, 0, Y); }
    x.restore();
  }
  // x: lienzo de W de ancho; H: alto del video entero
  function dibujar(x, s, W, H, tt) {
    const j = cual(s, tt); if (j < 0) return false;
    const f = s.frases[j], e = aspecto(s), m = acomodar(x, f, s, e, W), sig = s.frases[j + 1], pegada = sig && sig.t0 - f.t1 < 0.05;
    let act = -1; f.p.forEach((w, i) => { if (tt >= w.a) act = i; }); if (e.uno && act < 0) act = 0;
    x.save(); x.translate(W / 2, H / 2 + H * s.y); x.globalAlpha = pegada ? 1 : lim((f.t1 - tt) / SALE, 0, 1); if (!e.entra && !e.letra) x.globalAlpha *= lim((tt - f.t0) / 0.08 + 0.25, 0, 1);
    if (e.fondo || e.fondoA) { const a = m.px * 0.38; x.fillStyle = e.fondoA ? e.a : e.fondo; redondo(x, -m.ancho / 2 - a, -m.alto / 2 - a * 0.45, m.ancho + a * 2, m.alto + a * 0.9, e.fondoA ? m.px * 0.08 : m.px * 0.32); x.fill(); }
    f.p.forEach((w, i) => {
      if (e.uno && i !== act) return;
      const fin = f.p[i + 1]?.a ?? f.t1, dura = Math.max(0.05, fin - w.a); // hasta que empieza la otra, para que no parpadee
      palabra(x, e, m, i, { u: Math.max(0, tt - w.a), suena: i === act, dicha: tt >= w.a || e.uno, dura, n: j * 2 + i, avance: lim((tt - w.a) / Math.max(0.05, w.b - w.a), 0, 1) }, W, tt);
    });
    x.restore(); return true;
  }
  // Si el cuadro es igual al anterior devuelve la misma clave; null: se está moviendo
  function clave(s, tt) {
    const j = cual(s, tt); if (j < 0) return 'nada';
    const f = s.frases[j], e = aspecto(s); if (e.neon || e.act === 'tiembla' || tt - f.t0 < 0.1 || f.t1 - tt < SALE + 0.04) return null;
    let act = -1; f.p.forEach((w, i) => { if (tt >= w.a) act = i; }); const w = f.p[act];
    return w && (tt - w.a < 0.4 || ((e.llena || e.letra) && tt < w.b + 0.05) || (act && e.apaga && tt - w.a < 0.5)) ? null : `${j}:${act}`;
  }
  // Franja del video que ocupan, para no dibujar el cuadro entero
  function franja(x, s, W, H) {
    const e = aspecto(s), par = n => Math.round(n / 2) * 2; let alto = 0, px = 0; for (const f of s.frases) { const m = acomodar(x, f, s, e, W); alto = Math.max(alto, m.alto); px = Math.max(px, m.px); }
    const c = H / 2 + H * s.y, medio = (alto / 2 + px) * (e.entra === 'golpe' ? 1.5 : 1.15), y = lim(par(c - medio), 0, H - 2); return { y, h: lim(par(medio * 2), 2, H - y) };
  }
  const texto = f => f.p.map(w => w.w).join(' ');

  return { MAX, ESTILOS, LETRAS, PESO, LARGOS, nuevos, limpiar, agrupar, repartir, dibujar, clave, franja, olvidar, aspecto, cual, texto };
});
