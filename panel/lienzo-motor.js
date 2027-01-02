// Motor del lienzo comunitario: pinceles, trazos e imágenes sobre cuadros de 512 px.
// Lo usan la página y el servidor (lib/lienzo-servidor.js) con el mismo código, así todos ven el mismo dibujo.
((raiz, crear) => { if (typeof module === 'object') module.exports = crear(); else raiz.Motor = crear(); })(globalThis, () => {
  const CUADRO = 512, LADO = 16384, LINEA = LADO / CUADRO;
  const CAPAS = ['Fondo', 'Color', 'Sombras y luces', 'Líneas'];
  const MODOS = { normal: ['Normal', 'source-over'], multiplicar: ['Multiplicar', 'multiply'], trama: ['Trama', 'screen'], superponer: ['Superponer', 'overlay'], suma: ['Añadir', 'lighter'], luzsuave: ['Luz suave', 'soft-light'], luzfuerte: ['Luz fuerte', 'hard-light'], oscurecer: ['Oscurecer', 'darken'], aclarar: ['Aclarar', 'lighten'], subexponer: ['Subexponer color', 'color-burn'], sobreexponer: ['Sobreexponer color', 'color-dodge'], diferencia: ['Diferencia', 'difference'], exclusion: ['Exclusión', 'exclusion'], tono: ['Tono', 'hue'], saturacion: ['Saturación', 'saturation'], color: ['Color', 'color'], luminosidad: ['Luminosidad', 'luminosity'], borrar: ['Borrar', 'destination-out'] };
  const MAX = { puntos: 4000, sellos: 60000, tam: 600, partes: 24, parte: 2048, cuadros: 220 };

  // punta: forma del sello · linea: trazo continuo, sin sellos · esp: separación (en tamaños) · flujo: fuerza de cada sello
  // pt / po: cuánto baja el tamaño / la fuerza sin presión · afila: se afina al empezar y acabar
  // az: azar [posición, tamaño, giro, tono] · sigue: gira con la línea · g: grupo · simple: sale también en «Simple»
  const PINCELES = {
    // Los principales, en el orden y con los grosores de ibis
    plumasuave: { n: 'Pluma (Suave)', g: 'Básicos', punta: 'media', esp: 0.06, flujo: 0.7, pt: 0.05, afila: 1, tam: 10 },
    pluma: { n: 'Pluma (Fuerte)', g: 'Básicos', linea: 1, pt: 0.05, afila: 1, tam: 10 },
    rotusuave: { n: 'Rotulador (Suave)', g: 'Básicos', punta: 'media', esp: 0.06, flujo: 0.7, pt: 1, tam: 5 },
    fija: { n: 'Rotulador (Fuerte)', g: 'Básicos', linea: 1, pt: 1, tam: 2 },
    aero: { n: 'Aerógrafo (Normal)', g: 'Aerógrafo', punta: 'suave', esp: 0.08, flujo: 0.09, pt: 1, po: 0.15, simple: 1, tam: 90 },
    plumag: { n: 'Pluma G', g: 'Básicos', linea: 1, pt: 0, afila: 1, tam: 12 },
    pixel: { n: 'Digital (píxel)', g: 'Básicos', punta: 'pixel', esp: 0.2, flujo: 1, pt: 1, tam: 2 },
    lapiz: { n: 'Lápiz (grafito)', g: 'Lápices', punta: 'grano', esp: 0.12, flujo: 0.55, pt: 0.5, po: 0.25, az: [0.05, 0, 1, 0], tam: 8 },
    lapizfino: { n: 'Portaminas', g: 'Lápices', punta: 'grano', esp: 0.15, flujo: 0.75, pt: 0.7, po: 0.3, az: [0.08, 0.1, 1, 0], tam: 4 },
    crayon: { n: 'Crayón', g: 'Lápices', punta: 'cera', esp: 0.14, flujo: 0.6, pt: 0.75, po: 0.5, az: [0.04, 0.05, 1, 0], tam: 26 },
    tiza: { n: 'Tiza', g: 'Lápices', punta: 'tiza', esp: 0.18, flujo: 0.5, pt: 0.8, po: 0.4, az: [0.06, 0.1, 1, 0], tam: 34 },
    carbon: { n: 'Carboncillo', g: 'Lápices', punta: 'tiza', esp: 0.09, flujo: 0.22, pt: 0.6, po: 0.2, az: [0.12, 0.2, 1, 0], tam: 40 },
    aerofuerte: { n: 'Aerógrafo (Trapecio)', g: 'Aerógrafo', punta: 'media', esp: 0.08, flujo: 0.16, pt: 1, po: 0.2, tam: 70 },
    spray: { n: 'Espray (partículas)', g: 'Aerógrafo', punta: 'gotas', esp: 0.16, flujo: 0.7, pt: 1, az: [0.15, 0.2, 1, 0], tam: 70 },
    pincel: { n: 'Pincel de tinta', g: 'Pinceles', linea: 1, pt: 0, afila: 1, tam: 26 },
    plano: { n: 'Pincel plano', g: 'Pinceles', punta: 'plana', esp: 0.05, flujo: 0.5, pt: 0.8, sigue: 1, tam: 40 },
    oleo: { n: 'Óleo (cerdas)', g: 'Pinceles', punta: 'cerdas', esp: 0.04, flujo: 0.4, pt: 0.7, sigue: 1, tam: 48 },
    acuarela: { n: 'Acuarela', g: 'Pinceles', punta: 'agua', esp: 0.07, flujo: 0.09, pt: 0.6, po: 0.4, az: [0.06, 0.15, 1, 0], tam: 60 },
    gouache: { n: 'Gouache', g: 'Pinceles', punta: 'cera', esp: 0.06, flujo: 0.8, pt: 0.7, az: [0.02, 0.05, 1, 0], tam: 36 },
    marcador: { n: 'Marcador', g: 'Pinceles', punta: 'chaflan', esp: 0.05, flujo: 1, pt: 1, tam: 30, op: 0.55 },
    puntos: { n: 'Línea de puntos', g: 'Efectos', punta: 'dura', esp: 1.8, flujo: 1, pt: 1, tam: 10 },
    guiones: { n: 'Guiones', g: 'Efectos', punta: 'guion', esp: 1.7, flujo: 1, pt: 1, sigue: 1, tam: 18 },
    estrellas: { n: 'Estrellas', g: 'Efectos', punta: 'estrella', esp: 1.1, flujo: 1, pt: 1, az: [0.7, 0.6, 1, 0], tam: 36 },
    corazones: { n: 'Corazones', g: 'Efectos', punta: 'corazon', esp: 1.15, flujo: 1, pt: 1, az: [0.5, 0.5, 0.15, 0], tam: 36 },
    flores: { n: 'Flores', g: 'Efectos', punta: 'flor', esp: 1.05, flujo: 1, pt: 1, az: [0.6, 0.5, 1, 0.12], tam: 46 },
    hojas: { n: 'Hojas', g: 'Efectos', punta: 'hoja', esp: 0.55, flujo: 1, pt: 1, az: [0.45, 0.5, 1, 0.06], tam: 40 },
    nieve: { n: 'Brillos', g: 'Efectos', punta: 'brillo', esp: 1.2, flujo: 1, pt: 1, az: [1, 0.8, 0, 0], tam: 44 },
    neon: { n: 'Neón', g: 'Efectos', linea: 1, neon: 1, pt: 1, tam: 14 },
    arcoiris: { n: 'Arcoíris', g: 'Efectos', punta: 'dura', esp: 0.06, flujo: 1, pt: 0.8, arco: 1, tam: 26 },
  };

  const lim = (x, a, b) => Math.min(b, Math.max(a, x));
  const azarDe = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const clave = (c, x, y) => `${c}/${x}/${y}`;
  const partirClave = k => k.split('/').map(Number);
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function aHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const a = Math.max(r, g, b), c = Math.min(r, g, b), d = a - c, l = (a + c) / 2; let h = 0; if (d) h = a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; }

  /* ---- Validar lo que manda alguien: se rehace campo por campo. Devuelve null si no sirve. ---- */
  const num = (x, a, b, d) => (typeof x === 'number' && Number.isFinite(x) ? lim(x, a, b) : d);
  function limpiar(o) {
    if (!o || typeof o !== 'object' || !Number.isInteger(o.c) || o.c < 0 || o.c > 1e6) return null; // si esa capa existe y se puede usar lo mira el servidor
    const r = { h: o.h, c: o.c, op: num(o.op, 0.01, 1, 1), m: Object.hasOwn(MODOS, o.m) ? o.m : 'normal', ...(o.b && { b: 1 }), ...(o.tot && { tot: 1 }), ...(Number.isInteger(o.gr) && o.gr > 0 && o.gr < 2 ** 31 && { gr: o.gr }) }; // gr: trozos de una misma acción, se deshacen juntos · tot: borra también lo de otras personas (el servidor solo se lo deja a la dueña)
    if (o.h === 'trazo') {
      if (!Object.hasOwn(PINCELES, o.p) || !Array.isArray(o.pts) || o.pts.length < 3 || o.pts.length % 3 || o.pts.length > MAX.puntos * 3) return null;
      if (!o.pts.every(x => typeof x === 'number' && Number.isFinite(x))) return null;
      const s = o.sim;
      Object.assign(r, { p: o.p, col: /^#[0-9a-f]{6}$/.test(o.col) ? o.col : '#000000', t: num(o.t, 0.5, MAX.tam, 8), s: num(o.s, 0, 2 ** 31, 1) | 0, pts: o.pts.map((x, i) => (i % 3 === 2 ? lim(x, 0, 1) : lim(x, -LADO, LADO * 2))) });
      if (s && ['v', 'h', 'r'].includes(s.t)) r.sim = { t: s.t, x: num(s.x, 0, LADO, 0), y: num(s.y, 0, LADO, 0), n: Math.round(num(s.n, 2, 16, 6)) };
      return costo(r) > MAX.sellos ? null : r;
    }
    if (o.h !== 'img' || !Array.isArray(o.partes) || !o.partes.length || o.partes.length > MAX.partes) return null;
    r.partes = [];
    for (const q of o.partes) {
      const p = { x: q?.x, y: q?.y, w: q?.w, h: q?.h, m: Object.hasOwn(MODOS, q?.m) ? q.m : 'normal' };
      if (![p.x, p.y, p.w, p.h].every(Number.isInteger) || p.w < 1 || p.h < 1 || p.w > MAX.parte || p.h > MAX.parte || Math.abs(p.x) > LADO || Math.abs(p.y) > LADO) return null;
      r.partes.push(p);
    }
    if (r.partes.reduce((s, p) => s + p.w * p.h, 0) > 2 * MAX.parte ** 2) return null;
    return r;
  }
  const copias = s => (!s ? 1 : s.t === 'r' ? s.n : 2);
  function costo(o) {
    const p = PINCELES[o.p]; let l = 0; for (let i = 3; i < o.pts.length; i += 3) l += Math.hypot(o.pts[i] - o.pts[i - 3], o.pts[i + 1] - o.pts[i - 2]);
    return (o.pts.length / 3 + l / Math.max(0.6, (p.linea ? 0.25 : p.esp) * o.t * 0.5)) * copias(o.sim);
  }

  // Capa sobre la que se recorta cada capa con recorte: la primera sin recorte que tenga debajo, suya o común
  // Carpetas: una capa con «en» va dentro de la carpeta con ese id. r.de dice en cuál está cada una; el recorte mira solo a las de su misma carpeta, y a una carpeta entera como si fuera una capa.
  function bases(capas) { const r = new Map(), cs = new Map(capas.filter(c => c.car).map(c => [c.id, c])); r.de = new Map(); for (const c of capas) if (c.en && cs.has(c.en)) r.de.set(c.id, cs.get(c.en)); const en = c => r.de.get(c.id); capas.forEach((c, i) => { if (!c.clip) return; for (let j = i - 1; j >= 0; j--) if (!capas[j].clip && en(capas[j]) === en(c) && (!capas[j].u || capas[j].u === c.u)) { r.set(c.id, capas[j]); break; } }); return r; }

  // hoja(w, h): crea un canvas. Cambia entre el navegador y el servidor.
  function crear(hoja) {
    const puntas = new Map();
    function punta(tipo, color, px) {
      const n = px > 256 ? 512 : px > 128 ? 256 : px > 64 ? 128 : px > 32 ? 64 : px > 16 ? 32 : 16, k = `${tipo}|${color}|${n}`; let c = puntas.get(k); if (c) return c;
      c = hoja(n, n); const x = c.getContext('2d'), m = n / 2, az = azarDe(tipo.length * 977 + tipo.charCodeAt(0)), [r, g, b] = rgb(color), tinta = a => `rgba(${r},${g},${b},${a})`; x.fillStyle = x.strokeStyle = color; x.translate(m, m); x.scale(m, m);
      const bola = (paradas, q = 1) => { const d = x.createRadialGradient(0, 0, 0, 0, 0, q); for (const [p, a] of paradas) d.addColorStop(p, tinta(a)); x.fillStyle = d; x.beginPath(); x.arc(0, 0, q, 0, 7); x.fill(); };
      const punto = (X, Y, R) => { x.beginPath(); x.arc(X, Y, R, 0, 7); x.fill(); };
      const comer = (cuantos, max, fuerza) => { x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < cuantos; i++) { x.fillStyle = `rgba(0,0,0,${fuerza * (0.4 + az() * 0.6)})`; punto(az() * 2 - 1, az() * 2 - 1, 0.02 + az() * max); } x.globalCompositeOperation = 'source-over'; };
      if (tipo === 'suave') bola([[0, 1], [0.25, 0.78], [0.5, 0.38], [0.75, 0.1], [1, 0]]);
      else if (tipo === 'media') bola([[0, 1], [0.6, 0.95], [0.82, 0.5], [1, 0]]);
      else if (tipo === 'agua') { bola([[0, 0.7], [0.55, 0.72], [0.8, 0.8], [0.9, 0.5], [1, 0]]); comer(40, 0.22, 0.25); }
      else if (tipo === 'grano') { bola([[0, 1], [0.7, 0.9], [1, 0]]); comer(70, 0.13, 0.9); }
      else if (tipo === 'cera') { bola([[0, 1], [0.86, 1], [1, 0]]); comer(90, 0.12, 0.8); }
      else if (tipo === 'tiza') { bola([[0, 1], [0.8, 0.95], [1, 0]]); comer(260, 0.1, 1); }
      else if (tipo === 'gotas') for (let i = 0; i < 46; i++) { const a = az() * 7, d = Math.sqrt(az()) * 0.94; punto(Math.cos(a) * d, Math.sin(a) * d, 0.012 + az() * 0.035); }
      else if (tipo === 'plana') { x.globalAlpha = 0.95; x.fillRect(-0.14, -0.95, 0.28, 1.9); }
      else if (tipo === 'cerdas') for (let i = 0; i < 34; i++) { x.globalAlpha = 0.25 + az() * 0.75; punto((az() - 0.5) * 0.3, -0.93 + i / 33 * 1.86, 0.018 + az() * 0.034); }
      else if (tipo === 'chaflan') { x.rotate(-0.7); x.fillRect(-0.22, -0.92, 0.44, 1.84); }
      else if (tipo === 'guion') { x.beginPath(); x.roundRect(-0.95, -0.28, 1.9, 0.56, 0.2); x.fill(); }
      else if (tipo === 'estrella') { x.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? 0.42 : 0.96; x.lineTo(Math.cos(a) * d, Math.sin(a) * d); } x.fill(); }
      else if (tipo === 'corazon') { x.beginPath(); x.moveTo(0, 0.88); x.bezierCurveTo(-1.35, -0.05, -0.75, -1.15, 0, -0.42); x.bezierCurveTo(0.75, -1.15, 1.35, -0.05, 0, 0.88); x.fill(); }
      else if (tipo === 'flor') { for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; punto(Math.cos(a) * 0.54, Math.sin(a) * 0.54, 0.4); } x.fillStyle = '#ffe27a'; punto(0, 0, 0.26); }
      else if (tipo === 'hoja') { x.beginPath(); x.moveTo(-0.95, 0); x.quadraticCurveTo(0, -0.75, 0.95, 0); x.quadraticCurveTo(0, 0.75, -0.95, 0); x.fill(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 0.05; x.globalAlpha = 0.6; x.beginPath(); x.moveTo(-0.95, 0); x.lineTo(0.8, 0); x.stroke(); }
      else if (tipo === 'brillo') { x.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? 0.13 : 0.97; x.lineTo(Math.cos(a) * d, Math.sin(a) * d); } x.fill(); }
      else { x.beginPath(); x.arc(0, 0, 0.97, 0, 7); x.fill(); }
      if (puntas.size > 400) puntas.clear(); puntas.set(k, c); return c;
    }

    // Un trazo que va creciendo. Pinta en hojas propias del tamaño de los cuadros; al terminar se funden con la capa.
    // solo: clave de un único cuadro, para rehacerlo sin tocar los demás.
    class Trazo {
      constructor(o, solo = null) { this.o = o; this.p = PINCELES[o.p]; this.solo = solo; this.hojas = new Map(); this.sucias = new Set(); this.az = azarDe(o.s); this.n = 0; this.resto = 0; this.largo = 0; this.antes = null; this.hsl = this.p.arco || this.p.az?.[3] ? aHsl(rgb(o.col)) : null; }
      hoja(cx, cy) { const k = clave(this.o.c, cx, cy); if (this.solo && k !== this.solo) return null; let x = this.hojas.get(k); if (!x) { if (this.hojas.size >= MAX.cuadros) return null; this.hojas.set(k, x = hoja(CUADRO, CUADRO).getContext('2d')); } this.sucias.add(k); return x; }
      // Llama a f(contexto, desplazamiento) en cada cuadro que toca un círculo
      en(X, Y, R, f) { const a = Math.max(0, Math.floor((X - R) / CUADRO)), b = Math.min(LINEA - 1, Math.floor((X + R) / CUADRO)), c = Math.max(0, Math.floor((Y - R) / CUADRO)), d = Math.min(LINEA - 1, Math.floor((Y + R) / CUADRO)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const x = this.hoja(i, j); if (x) f(x, i * CUADRO, j * CUADRO); } }
      reflejos(f) { const s = this.o.sim; f((x, y) => [x, y], 0, 1); if (!s) return; if (s.t === 'v') f((x, y) => [2 * s.x - x, y], Math.PI, -1); else if (s.t === 'h') f((x, y) => [x, 2 * s.y - y], 0, -1); else for (let i = 1; i < s.n; i++) { const a = i * Math.PI * 2 / s.n, c = Math.cos(a), e = Math.sin(a); f((x, y) => [s.x + (x - s.x) * c - (y - s.y) * e, s.y + (x - s.x) * e + (y - s.y) * c], a, 1); } }
      tamano(pr) { return Math.max(0.5, this.o.t * (this.p.pt + (1 - this.p.pt) * pr)); }
      color(extra = 0) { if (!this.hsl) return this.o.col; const [h, s, l] = this.hsl, H = this.p.arco ? h + this.largo / Math.max(4, this.o.t) * 9 : h + extra * 360; const paso = Math.round((H % 360 + 360) % 360 / 6) * 6, S = this.p.arco ? Math.max(0.75, s) : s, L = this.p.arco ? lim(l, 0.5, 0.7) : l, q = S * Math.min(L, 1 - L), c = n => { const k = (n + paso / 30) % 12; return Math.round(255 * (L - q * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${c(0)}${c(8)}${c(4)}`; }
      sello(x, y, pr, ang) {
        const { p, az } = this, a = p.az || [0, 0, 0, 0]; let t = this.tamano(pr); const op = p.flujo * (p.po === undefined ? 1 : p.po + (1 - p.po) * pr);
        const r1 = az(), r2 = az(), r3 = az(), r4 = az(), r5 = az(); if (a[0]) { x += (r1 - 0.5) * 2 * a[0] * t; y += (r2 - 0.5) * 2 * a[0] * t; } if (a[1]) t *= 1 - r3 * a[1]; const g = (p.sigue ? ang : 0) + (a[2] ? (r4 - 0.5) * Math.PI * 2 * a[2] : 0), col = this.color((r5 - 0.5) * 2 * a[3]);
        if (p.punta === 'pixel') { const n = Math.max(1, Math.round(t)); this.reflejos(f => { const [X, Y] = f(x, y), i = Math.round(X - n / 2), j = Math.round(Y - n / 2); this.en(i + n / 2, j + n / 2, n / 2, (k, ox, oy) => { k.setTransform(1, 0, 0, 1, 0, 0); k.globalAlpha = 1; k.fillStyle = this.o.col; k.fillRect(i - ox, j - oy, n, n); }); }); return; }
        const img = punta(p.punta, col, t), e = t / img.width, m = img.width / 2;
        this.reflejos((f, giro, espejo) => { const [X, Y] = f(x, y), G = giro + g * espejo, c = Math.cos(G) * e, s = Math.sin(G) * e; this.en(X, Y, t * 0.72, (k, ox, oy) => { k.globalAlpha = op; k.setTransform(c, s, -s, c, X - ox, Y - oy); k.drawImage(img, -m, -m); }); });
      }
      tramo(x0, y0, p0, x1, y1, p1) {
        const { p } = this, w = (this.tamano(p0) + this.tamano(p1)) / 2;
        this.reflejos(f => { const [a, b] = f(x0, y0), [c, d] = f(x1, y1), R = Math.hypot(c - a, d - b) / 2 + w * (p.neon ? 2.2 : 0.6) + 2; this.en((a + c) / 2, (b + d) / 2, R, (k, ox, oy) => { k.setTransform(1, 0, 0, 1, -ox, -oy); k.lineCap = 'round'; k.lineJoin = 'round'; k.globalAlpha = 1; k.lineWidth = w; k.strokeStyle = this.o.col; k.beginPath(); k.moveTo(a, b); k.lineTo(c + 1e-3, d); k.stroke(); }); });
      }
      // Recorre un segmento ya suavizado
      seguir(x, y, pr) {
        const q = this.antes; this.antes = [x, y, pr]; if (this.p.neon) (this.camino ||= []).push([x, y]);
        if (!q) { if (this.p.linea) this.tramo(x, y, pr, x, y, pr); else if (!this.p.sigue) this.sello(x, y, pr, 0); return; }
        const d = Math.hypot(x - q[0], y - q[1]); if (!d) return; if (this.p.linea) { this.largo += d; this.tramo(q[0], q[1], q[2], x, y, pr); return; }
        const ang = Math.atan2(y - q[1], x - q[0]); let en = this.resto; while (en <= d) { const u = en / d, P = q[2] + (pr - q[2]) * u; this.largo += this.paso || 0; this.sello(q[0] + (x - q[0]) * u, q[1] + (y - q[1]) * u, P, ang); this.paso = Math.max(0.6, this.p.esp * this.tamano(P)); en += this.paso; } this.resto = en - d;
      }
      // Añade puntos [x, y, presión]. Curva por los puntos medios: da igual si llegan de uno en uno o todos juntos.
      mas(x, y, pr) {
        const a = this.b, b = this.c; this.b = b; this.c = [x, y, pr]; this.n++; if (!b) { this.resto = 0; this.seguir(x, y, pr); if (!this.p.linea) this.resto = this.paso = this.p.sigue ? 0.6 : Math.max(0.6, this.p.esp * this.tamano(pr)); return; }
        const i = a ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : b, f = [(b[0] + x) / 2, (b[1] + y) / 2, (b[2] + pr) / 2], l = Math.hypot(f[0] - i[0], f[1] - i[1]), n = lim(Math.ceil(l / Math.max(1.5, this.o.t * 0.12)), 1, 24);
        for (let j = 1; j <= n; j++) { const u = j / n, v = 1 - u; this.seguir(v * v * i[0] + 2 * u * v * b[0] + u * u * f[0], v * v * i[1] + 2 * u * v * b[1] + u * u * f[1], v * v * i[2] + 2 * u * v * b[2] + u * u * f[2]); }
      }
      fin() { if (this.c && this.n > 1) this.seguir(...this.c); else if (this.c && this.p.sigue) this.sello(...this.c, 0); if (this.p.neon) this.brillar(); return this; }
      brillar() { // varias pasadas del mismo camino, de ancha y clara a fina y casi blanca
        const { t: ancho, col } = this.o, claro = `rgb(${rgb(col).map(v => Math.round(v + (255 - v) * 0.8))})`, pasadas = [[2.3, 0.14, col], [1.8, 0.18, col], [1.4, 0.3, col], [1, 1, col], [0.42, 1, claro]];
        for (const x of this.hojas.values()) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, CUADRO, CUADRO); }
        for (const [q, a, c] of pasadas) this.reflejos(f => { for (const [k, x] of this.hojas) { const [, i, j] = partirClave(k); x.setTransform(1, 0, 0, 1, -i * CUADRO, -j * CUADRO); x.lineCap = x.lineJoin = 'round'; x.lineWidth = ancho * q; x.globalAlpha = a; x.strokeStyle = c; x.beginPath(); this.camino.forEach(([X, Y], n) => { const [u, v] = f(X, Y); if (n) x.lineTo(u, v); else { x.moveTo(u, v); x.lineTo(u + 1e-3, v); } }); x.stroke(); } });
      }
    }

    // Funde una hoja con el cuadro de la capa. ex: zonas reservadas de otras personas, donde no se pinta.
    function fundir(ctx, img, o, m, dx, dy, ox, oy, ex) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const fuera = (ex || []).filter(([x, y, w, h]) => x < ox + CUADRO && x + w > ox && y < oy + CUADRO && y + h > oy);
      if (fuera.length) { ctx.beginPath(); ctx.rect(0, 0, CUADRO, CUADRO); for (const [x, y, w, h] of fuera) ctx.rect(x - ox, y - oy, w, h); ctx.clip('evenodd'); }
      if (o.b && m !== 'borrar' && m !== 'normal') { const q = hoja(CUADRO, CUADRO), z = q.getContext('2d'); z.drawImage(img, dx, dy); z.globalCompositeOperation = 'destination-in'; z.drawImage(ctx.canvas, 0, 0); img = q; dx = dy = 0; }
      ctx.globalAlpha = o.op; ctx.globalCompositeOperation = o.b && m === 'normal' ? 'source-atop' : MODOS[m][1]; ctx.drawImage(img, dx, dy); ctx.restore();
    }
    function trazoDe(o, solo) { const t = new Trazo(o, solo); for (let i = 0; i < o.pts.length; i += 3) t.mas(o.pts[i], o.pts[i + 1], o.pts[i + 2]); return t.fin(); }
    // Cuadros que toca una acción. En los trazos solo se sabe después de dibujarlos.
    function tocados(o) { const s = new Set(); for (const p of o.partes) for (let j = Math.max(0, Math.floor(p.y / CUADRO)); j <= Math.min(LINEA - 1, Math.floor((p.y + p.h - 1) / CUADRO)); j++) for (let i = Math.max(0, Math.floor(p.x / CUADRO)); i <= Math.min(LINEA - 1, Math.floor((p.x + p.w - 1) / CUADRO)); i++) s.add(clave(o.c, i, j)); return [...s]; }
    // Aplica una acción a los cuadros. cuadro(clave): contexto, o null para saltarlo. imgs: las imágenes de cada parte. Devuelve las claves tocadas.
    function aplicar(o, cuadro, imgs, { solo = null, trazo = null } = {}) {
      if (o.h === 'trazo') { const t = trazo || trazoDe(o, solo), r = []; for (const [k, x] of t.hojas) { if (solo && k !== solo) continue; const [, i, j] = partirClave(k), q = cuadro(k); r.push(k); if (q) fundir(q, x.canvas, o, o.m, 0, 0, i * CUADRO, j * CUADRO, o.ex); } return r; }
      const ks = solo ? [solo] : tocados(o); for (const k of ks) { const q = cuadro(k); if (!q) continue; const [, i, j] = partirClave(k), ox = i * CUADRO, oy = j * CUADRO; o.partes.forEach((p, n) => { if (p.x < ox + CUADRO && p.x + p.w > ox && p.y < oy + CUADRO && p.y + p.h > oy) fundir(q, imgs[n], o, p.m, p.x - ox, p.y - oy, ox, oy, o.ex); }); } return ks;
    }
    // Junta las capas de un cuadro, de abajo arriba. img(id): su dibujo o null · vista(id): cuánto se ve · dibuja(imagen, fuerza, mezcla)
    let recorte = null;
    const grupos = [];
    function apilar(capas, base, img, vista, dibuja) {
      const de = base.de, hechas = new Set(), juntar = (f, n) => { // lo de una carpeta, aparte, en una sola imagen
        const x = grupos[n] ||= hoja(CUADRO, CUADRO).getContext('2d'); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, CUADRO, CUADRO); let algo = false;
        for (const c of capas) if (de.get(c.id) === f) una(c, (im, v, m) => { x.globalAlpha = v; x.globalCompositeOperation = m; x.drawImage(im, 0, 0); algo = true; }); return algo ? x.canvas : null;
      }, una = (c, dibuja) => {
        const v = c.op * vista(c.id); if (!v) return; let im = c.car ? juntar(c, 0) : img(c.id); if (!im) return; const b = c.clip && base.get(c.id);
        if (b) { if (!vista(b.id)) return; const bi = b.car ? juntar(b, 1) : img(b.id); if (!bi) return; recorte ||= hoja(CUADRO, CUADRO).getContext('2d'); recorte.globalCompositeOperation = 'copy'; recorte.drawImage(im, 0, 0); recorte.globalCompositeOperation = 'destination-in'; recorte.drawImage(bi, 0, 0); im = recorte.canvas; }
        dibuja(im, v, MODOS[c.m][1]);
      };
      for (const c of capas) {
        if (c.car) continue; const f = de?.get(c.id); if (!f) { una(c, dibuja); continue; } if (!vista(f.id) || !f.op || hechas.has(f)) continue;
        if (f.op * vista(f.id) === 1 && f.m === 'normal' && !f.clip) una(c, dibuja); else { hechas.add(f); una(f, dibuja); } // sin nada especial, las de dentro se mezclan como si no hubiera carpeta
      }
    }
    return { apilar, Trazo, trazoDe, fundir, aplicar, tocados, punta };
  }

  return { CUADRO, LADO, LINEA, CAPAS, MODOS, MAX, PINCELES, limpiar, bases, crear, clave, partirClave, rgb, aHsl, lim };
});
