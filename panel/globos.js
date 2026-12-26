// Globos y fondos de los stickers custom. Lo usan igual la página (para verlo al momento) y el bot (para el sticker final).
(raiz => {
  const LIENZOS = { cuadrado: ['Cuadrado', 1024, 1024], ancho: ['Ancho', 1350, 900], alto: ['Alto', 820, 1100] };
  const n = v => Math.round(v * 10) / 10;
  const poli = pts => `M${pts.map(p => `${n(p[0])} ${n(p[1])}`).join('L')}Z`;
  const caja = (x, y, w, h, r) => `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
  const elipse = (cx, cy, rx, ry = rx) => `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx - rx)} ${n(cy)}Z`;
  const unidad = pts => (x, y, w, h) => poli(pts.map(([u, v]) => [x + u * w, y + v * h]));
  const radial = (puntos, radio) => (x, y, w, h) => poli(Array.from({ length: puntos }, (_, i) => {
    const a = (i / puntos) * Math.PI * 2 - Math.PI / 2, f = radio(i);
    return [x + w / 2 + Math.cos(a) * w / 2 * f, y + h / 2 + Math.sin(a) * h / 2 * f];
  }));
  // Arcos alrededor de una elipse: nubes y flores
  const bultos = (k, dentro, curva) => (x, y, w, h) => {
    const pts = Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2 + Math.PI / k; return [x + w / 2 + Math.cos(a) * w / 2 * dentro, y + h / 2 + Math.sin(a) * h / 2 * dentro]; });
    return `M${n(pts[0][0])} ${n(pts[0][1])}${[...pts.slice(1), pts[0]].map((p, i) => { const r = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) / 2 * curva; return `A${n(r)} ${n(r)} 0 0 1 ${n(p[0])} ${n(p[1])}`; }).join('')}Z`;
  };
  // Borde de ondas o picos alrededor de un rectángulo
  const festón = picos => (x, y, w, h) => {
    const a = Math.min(w, h) * 0.055, X = x + a, Y = y + a, A = w - 2 * a, B = h - 2 * a;
    const nx = Math.max(3, Math.round(A / (a * 2))), ny = Math.max(3, Math.round(B / (a * 2)));
    const pts = [];
    for (let i = 0; i < nx; i++) pts.push([X + A * i / nx, Y, 0, -1]);
    for (let i = 0; i < ny; i++) pts.push([X + A, Y + B * i / ny, 1, 0]);
    for (let i = 0; i < nx; i++) pts.push([X + A - A * i / nx, Y + B, 0, 1]);
    for (let i = 0; i < ny; i++) pts.push([X, Y + B - B * i / ny, -1, 0]);
    return `M${n(X)} ${n(Y)}${pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length], r = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2;
      return picos ? `L${n((p[0] + q[0]) / 2 + p[2] * a)} ${n((p[1] + q[1]) / 2 + p[3] * a)}L${n(q[0])} ${n(q[1])}` : `A${n(r)} ${n(r)} 0 0 1 ${n(q[0])} ${n(q[1])}`;
    }).join('')}Z`;
  };
  const min = Math.min;
  // id: [nombre, zona del texto dentro de la caja, dibujo, extra]
  const FORMAS = {
    redondo: ['Redondo', [0.06, 0.06, 0.88, 0.88], (x, y, w, h) => caja(x, y, w, h, min(w, h) * 0.2)],
    ovalo: ['Óvalo', [0.13, 0.15, 0.74, 0.7], (x, y, w, h) => elipse(x + w / 2, y + h / 2, w / 2, h / 2)],
    pildora: ['Píldora', [0.12, 0.08, 0.76, 0.84], (x, y, w, h) => caja(x, y, w, h, min(w, h) / 2)],
    cuadro: ['Rectángulo', [0.05, 0.05, 0.9, 0.9], (x, y, w, h) => caja(x, y, w, h, 0)],
    nube: ['Nube', [0.15, 0.16, 0.7, 0.68], bultos(11, 0.84, 1.12)],
    flor: ['Flor', [0.2, 0.2, 0.6, 0.6], bultos(8, 0.7, 1.01)],
    ondas: ['Ondas', [0.09, 0.09, 0.82, 0.82], festón(false)],
    electrico: ['Eléctrico', [0.09, 0.09, 0.82, 0.82], festón(true)],
    grito: ['Grito', [0.19, 0.2, 0.62, 0.6], radial(36, i => (i % 2 ? 0.8 : 1))],
    explosion: ['Explosión', [0.23, 0.26, 0.54, 0.48], radial(28, i => (i % 2 ? 0.68 : [1, 0.86, 0.96, 0.82, 1, 0.9, 0.84][(i / 2) % 7]))],
    susurro: ['Susurro', [0.06, 0.06, 0.88, 0.88], (x, y, w, h) => caja(x, y, w, h, min(w, h) * 0.2)],
    corazon: ['Corazón', [0.15, 0.17, 0.7, 0.44], (x, y, w, h) => { const p = (u, v) => `${n(x + u * w)} ${n(y + v * h)}`; return `M${p(0.5, 0.17)}C${p(0.54, 0.06)} ${p(0.62, 0)} ${p(0.73, 0)}C${p(0.88, 0)} ${p(1, 0.12)} ${p(1, 0.32)}C${p(1, 0.6)} ${p(0.78, 0.8)} ${p(0.5, 1)}C${p(0.22, 0.8)} ${p(0, 0.6)} ${p(0, 0.32)}C${p(0, 0.12)} ${p(0.12, 0)} ${p(0.27, 0)}C${p(0.38, 0)} ${p(0.46, 0.06)} ${p(0.5, 0.17)}Z`; }],
    estrella: ['Estrella', [0.25, 0.33, 0.5, 0.36], radial(10, i => (i % 2 ? 0.58 : 1))],
    hexagono: ['Hexágono', [0.12, 0.07, 0.76, 0.86], unidad([[0.14, 0], [0.86, 0], [1, 0.5], [0.86, 1], [0.14, 1], [0, 0.5]])],
    cartel: ['Cartel', [0.11, 0.09, 0.78, 0.82], unidad([[0, 0], [1, 0], [0.92, 0.5], [1, 1], [0, 1], [0.08, 0.5]])],
    nota: ['Nota', [0.06, 0.07, 0.82, 0.86], (x, y, w, h) => { const c = min(w, h) * 0.18; return poli([[x, y], [x + w - c, y], [x + w, y + c], [x + w, y + h], [x, y + h]]); }, (x, y, w, h) => { const c = min(w, h) * 0.18; return poli([[x + w - c, y], [x + w, y + c], [x + w - c, y + c]]); }],
    pixel: ['Píxel', [0.08, 0.08, 0.84, 0.84], (x, y, w, h) => { const s = min(w, h) * 0.055, X = x + w, Y = y + h; return poli([[x + 2 * s, y], [X - 2 * s, y], [X - 2 * s, y + s], [X - s, y + s], [X - s, y + 2 * s], [X, y + 2 * s], [X, Y - 2 * s], [X - s, Y - 2 * s], [X - s, Y - s], [X - 2 * s, Y - s], [X - 2 * s, Y], [x + 2 * s, Y], [x + 2 * s, Y - s], [x + s, Y - s], [x + s, Y - 2 * s], [x, Y - 2 * s], [x, y + 2 * s], [x + s, y + 2 * s], [x + s, y + s], [x + 2 * s, y + s]]); }],
    gato: ['Gatito', [0.07, 0.27, 0.86, 0.66], (x, y, w, h) => { const Y = y + h * 0.2, r = min(w, h) * 0.2, o = min(w * 0.24, h * 0.45); return caja(x, Y, w, h * 0.8, r) + poli([[x + r * 0.35, y], [x + o, Y + r * 0.3], [x + 1, Y + r]]) + poli([[x + w - r * 0.35, y], [x + w - 1, Y + r], [x + w - o, Y + r * 0.3]]); }],
    osito: ['Osito', [0.07, 0.24, 0.86, 0.69], (x, y, w, h) => { const Y = y + h * 0.16, r = min(w, h) * 0.15; return caja(x, Y, w, h * 0.84, min(w, h) * 0.24) + elipse(x + r * 1.25, y + r, r) + elipse(x + w - r * 1.25, y + r, r); }],
    ninguno: ['Sin globo', [0, 0, 1, 1], () => ''],
  };
  const COLAS = { punta: 'Punta', curva: 'Curva', burbujas: 'Burbujas', no: 'Sin punta' };

  const corazon = (x, y, s) => `M${n(x)} ${n(y - s * 0.3)}C${n(x + s * 0.2)} ${n(y - s * 0.9)} ${n(x + s)} ${n(y - s * 0.6)} ${n(x + s * 0.85)} ${n(y)}Q${n(x + s * 0.6)} ${n(y + s * 0.5)} ${n(x)} ${n(y + s * 0.85)}Q${n(x - s * 0.6)} ${n(y + s * 0.5)} ${n(x - s * 0.85)} ${n(y)}C${n(x - s)} ${n(y - s * 0.6)} ${n(x - s * 0.2)} ${n(y - s * 0.9)} ${n(x)} ${n(y - s * 0.3)}Z`;
  const estrella = (x, y, s, puntas, dentro) => poli(Array.from({ length: puntas * 2 }, (_, i) => { const a = i * Math.PI / puntas - Math.PI / 2, r = i % 2 ? s * dentro : s; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }));
  // Mosaicos: [nombre, tamaño, dibujo con el segundo color, giro]. s = lado del mosaico
  const MOSAICOS = {
    lunares: ['Lunares', 1.2, s => elipse(s * 0.25, s * 0.25, s * 0.15) + elipse(s * 0.75, s * 0.75, s * 0.15)],
    rayas: ['Rayas', 0.8, s => `M0 0H${n(s / 2)}V${n(s)}H0Z`, 45],
    cuadros: ['Cuadros', 1.2, s => `M0 0H${n(s / 2)}V${n(s / 2)}H0ZM${n(s / 2)} ${n(s / 2)}H${n(s)}V${n(s)}H${n(s / 2)}Z`],
    corazones: ['Corazones', 1.5, s => corazon(s * 0.25, s * 0.25, s * 0.18) + corazon(s * 0.75, s * 0.75, s * 0.18)],
    estrellas: ['Estrellas', 1.5, s => estrella(s * 0.25, s * 0.25, s * 0.2, 5, 0.5) + estrella(s * 0.75, s * 0.75, s * 0.2, 5, 0.5)],
    brillos: ['Brillos', 1.7, s => estrella(s * 0.27, s * 0.3, s * 0.24, 4, 0.28) + estrella(s * 0.75, s * 0.74, s * 0.15, 4, 0.28)],
    olas: ['Olas', 1, s => `M0 ${n(s * 0.35)}Q${n(s * 0.25)} ${n(s * 0.05)} ${n(s * 0.5)} ${n(s * 0.35)}T${n(s)} ${n(s * 0.35)}V${n(s * 0.6)}Q${n(s * 0.75)} ${n(s * 0.9)} ${n(s * 0.5)} ${n(s * 0.6)}T0 ${n(s * 0.6)}Z`],
    confeti: ['Confeti', 2, s => [[0.12, 0.2, 20], [0.5, 0.1, 80], [0.82, 0.3, 130], [0.3, 0.55, 150], [0.66, 0.62, 45], [0.15, 0.85, 100], [0.85, 0.86, 10], [0.5, 0.86, 60]].map(([u, v, g]) => { const a = g * Math.PI / 180, c = Math.cos(a) * s, d = Math.sin(a) * s; return poli([[-0.07, -0.025], [0.07, -0.025], [0.07, 0.025], [-0.07, 0.025]].map(([p, q]) => [u * s + p * c - q * d, v * s + p * d + q * c])); }).join('')],
    cuaderno: ['Cuaderno', 0.9, s => `M0 ${n(s * 0.92)}H${n(s)}V${n(s)}H0Z`],
  };
  const RELLENOS = {
    nada: 'Sin fondo', color: 'Un color', degradado: 'Degradado', diagonal: 'Diagonal', centro: 'Resplandor', rayos: 'Rayos', semitono: 'Cómic',
    ...Object.fromEntries(Object.entries(MOSAICOS).map(([k, v]) => [k, v[0]])), imagen: 'Mi imagen',
  };

  // f: relleno normalizado; [x, y, w, h]: zona que cubre; base: lado menor del sticker. Devuelve [defs, pintura]
  function pintura(f, [x, y, w, h], base, id, href) {
    const ref = `url(#${id})`;
    if (f.tipo === 'color') return ['', f.color];
    if (f.tipo === 'imagen') {
      if (!href) return ['', f.color];
      return [`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"><rect width="${n(w)}" height="${n(h)}" fill="${f.color}"/><image href="${href}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="xMidYMid slice"/></pattern>`, ref];
    }
    const paradas = `<stop offset="0" stop-color="${f.color}"/><stop offset="1" stop-color="${f.color2}"/>`;
    if (f.tipo === 'degradado' || f.tipo === 'diagonal') return [`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(x)}" y1="${n(y)}" x2="${n(f.tipo === 'diagonal' ? x + w : x)}" y2="${n(y + h)}">${paradas}</linearGradient>`, ref];
    if (f.tipo === 'centro') return [`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" r="${n(Math.hypot(w, h) / 2)}">${paradas}</radialGradient>`, ref];
    const patron = (X, Y, W, H, d, giro = 0) => [`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n(X)}" y="${n(Y)}" width="${n(W)}" height="${n(H)}"${giro ? ` patternTransform="rotate(${giro})"` : ''}><rect width="${n(W)}" height="${n(H)}" fill="${f.color}"/><path d="${d}" fill="${f.color2}"/></pattern>`, ref];
    if (f.tipo === 'rayos') {
      const k = Math.round(14 / f.escala), R = Math.hypot(w, h);
      const punto = i => { const a = i * Math.PI / k; return `${n(w / 2 + Math.cos(a) * R)} ${n(h / 2 + Math.sin(a) * R)}`; };
      return patron(x, y, w, h, Array.from({ length: k }, (_, i) => `M${n(w / 2)} ${n(h / 2)}L${punto(i * 2)}L${punto(i * 2 + 1)}Z`).join(''));
    }
    if (f.tipo === 'semitono') {
      const s = Math.max(base * 0.05 * f.escala, Math.max(w, h) / 40);
      let d = '';
      for (let j = 0, Y = 0; Y < h + s; j++, Y = j * s * 0.86) for (let X = j % 2 ? s / 2 : 0; X < w + s; X += s) { const r = s * 0.52 * Math.min(1, Y / h); if (r > s * 0.06) d += elipse(X, Y, r); }
      return patron(x, y, w, h, d);
    }
    const [, tam, dibujo, giro] = MOSAICOS[f.tipo];
    const s = base * 0.13 * tam * f.escala;
    return patron(x, y, s, s, dibujo(s), giro);
  }

  function cola(tipo, x, y, w, h, tx, ty) {
    if (tipo === 'no') return '';
    const cx = x + w / 2, cy = y + h / 2, m = min(w, h);
    const largo = Math.hypot(tx - cx, ty - cy);
    if (largo < 1) return '';
    const ux = (tx - cx) / largo, uy = (ty - cy) / largo;
    const borde = 1 / Math.hypot(ux / (w / 2), uy / (h / 2));
    if (tipo === 'burbujas') {
      if (largo <= borde) return '';
      return [[0.22, 0.075], [0.62, 0.052], [0.97, 0.032]].map(([t, r]) => { const d = borde + (largo - borde) * t; return elipse(cx + ux * d, cy + uy * d, m * r); }).join('');
    }
    const bx = cx + ux * borde * 0.5, by = cy + uy * borde * 0.5, a = m * 0.17;
    const p = [bx - uy * a, by + ux * a], q = [bx + uy * a, by - ux * a];
    if (tipo === 'punta') return poli([p, [tx, ty], q]);
    const medio = (largo - borde * 0.5) * 0.55, giro = m * 0.16;
    const c = k => `${n(bx + ux * medio + uy * (giro + a * k))} ${n(by + uy * medio - ux * (giro + a * k))}`;
    return `M${n(p[0])} ${n(p[1])}Q${c(-0.45)} ${n(tx)} ${n(ty)}Q${c(0.45)} ${n(q[0])} ${n(q[1])}Z`;
  }

  const lienzo = (W, H, dentro) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${dentro}</svg>`;

  // href: { fondo, globo } con las imágenes propias. id: prefijo para que no choquen dos dibujos en la misma página
  function fondo(d, W, H, href = {}, id = 'f') {
    if (d.fondo.tipo === 'nada') return '';
    const [defs, tinta] = pintura(d.fondo, [0, 0, W, H], min(W, H), `${id}-fondo`, href.fondo);
    return lienzo(W, H, `<defs>${defs}</defs><rect width="${W}" height="${H}" fill="${tinta}"/>`);
  }
  function globo(d, W, H, href = {}, id = 'g') {
    const g = d.globo;
    if (g.forma === 'ninguno') return '';
    const x = g.x * W, y = g.y * H, w = g.w * W, h = g.h * H, m = min(W, H);
    const [, , forma, extra] = FORMAS[g.forma];
    const tx = g.cola.x * W, ty = g.cola.y * H, conCola = g.cola.tipo !== 'no';
    const x0 = conCola ? min(x, tx) : x, y0 = conCola ? min(y, ty) : y;
    const zona = [x0, y0, Math.max(x + w, conCola ? tx : 0) - x0, Math.max(y + h, conCola ? ty : 0) - y0];
    const [defs, tinta] = pintura(g.relleno, zona, m, `${id}-globo`, href.globo);
    const trazos = [forma(x, y, w, h), cola(g.cola.tipo, x, y, w, h, tx, ty)].filter(Boolean).map(t => `<path d="${t}"/>`).join('');
    const grosor = n(g.grosor * m * 2);
    const guiones = g.forma === 'susurro' ? ` stroke-dasharray="${n(m * 0.035)} ${n(m * 0.03)}" stroke-linecap="round"` : '';
    // El trazo va debajo y el relleno encima: así el globo y su punta quedan unidos sin líneas por dentro
    return lienzo(W, H, `<defs>${defs}</defs>${g.sombra ? `<g transform="translate(${n(m * 0.016)} ${n(m * 0.02)})" opacity=".28" fill="#000" stroke="#000" stroke-width="${grosor}" stroke-linejoin="round">${trazos}</g>` : ''}${grosor ? `<g fill="none" stroke="${g.linea}" stroke-width="${grosor}" stroke-linejoin="round"${guiones}>${trazos}</g>` : ''}<g fill="${tinta}">${trazos}</g>${extra && grosor ? `<path d="${extra(x, y, w, h)}" fill="${g.linea}" fill-opacity=".18" stroke="${g.linea}" stroke-width="${grosor / 2}" stroke-linejoin="round"/>` : ''}`);
  }
  // Zona del texto, en proporción al sticker
  function interior({ forma, x, y, w, h }) {
    const [a, b, c, e] = FORMAS[forma][1];
    return { x: x + w * a, y: y + h * b, w: w * c, h: h * e };
  }

  // Sitio de la foto respondida cuando va sola: se guarda medido desde la zona del texto y nunca se sale del sticker
  function cajaSola(zona, s) {
    const lim = (v, a, b) => Math.min(b, Math.max(a, v)), w = lim(s.w * zona.w, 0.05, 1), h = lim(s.h * zona.h, 0.05, 1);
    return { x: lim(zona.x + s.x * zona.w, 0, 1 - w), y: lim(zona.y + s.y * zona.h, 0, 1 - h), w, h };
  }

  const Globos = { LIENZOS, FORMAS, COLAS, RELLENOS, fondo, globo, interior, cajaSola };
  if (typeof module === 'object' && module.exports) module.exports = Globos; else raiz.Globos = Globos;
})(globalThis);
