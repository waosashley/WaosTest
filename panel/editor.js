// Editor de stickers custom. Lo usan la página pública (cada quien, lo suyo) y el panel (la dueña, todos los perfiles).
globalThis.Editor = (() => {
  const G = globalThis.Globos, BASE = 'scustom/';
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), copia = x => JSON.parse(JSON.stringify(x)), lim = (x, a, b) => Math.min(b, Math.max(a, x));
  const COLORES = ['#ffffff', '#000000', '#ff5c7a', '#ff9ab0', '#ffb347', '#ffe27a', '#8fd694', '#7fd6f7', '#5b7cfa', '#b79cf5'];
  const TABS = [['personaje', 'Personaje'], ['globo', 'Globo'], ['fondo', 'Fondo'], ['texto', 'Texto'], ['guardar', 'Nombre']];
  const PISTAS = { personaje: 'Arrastra tu personaje. El círculo azul cambia su tamaño.', globo: 'Arrastra el globo. El círculo rojo es la punta: llévalo hacia tu personaje.', fondo: 'Los cuadritos son transparentes: no se ven en el sticker.', texto: 'Así se verá el texto que escribas con el comando.', guardar: 'Ponle nombre y guárdalo.' };
  // Acomodos rápidos: formato, caja del globo, punta y sitio del personaje (centro y tamaño máximo)
  const ACOMODOS = [
    ['Globo arriba', 'cuadrado', [0.05, 0.04, 0.9, 0.42], [0.52, 0.57], [0.5, 0.75, 0.6, 0.48]], ['Globo abajo', 'cuadrado', [0.05, 0.54, 0.9, 0.42], [0.5, 0.45], [0.5, 0.25, 0.6, 0.48]],
    ['A la izquierda', 'ancho', [0.03, 0.05, 0.5, 0.88], [0.6, 0.35], [0.78, 0.52, 0.4, 0.92]], ['A la derecha', 'ancho', [0.47, 0.05, 0.5, 0.88], [0.4, 0.35], [0.22, 0.52, 0.4, 0.92]],
  ];
  let O = null, N = null, L = null, E = null, error = '', seguro = '', arr = null, reloj, pide = 0, tAviso, filtro = '';
  const $ = s => N?.querySelector(s);

  async function pedir(ruta, datos, crudo) {
    let r;
    try { r = await fetch(BASE + ruta, { method: datos ? 'POST' : 'GET', headers: datos ? { 'X-Panel': '1', ...(crudo ? {} : { 'Content-Type': 'application/json' }) } : {}, body: datos && (crudo ? datos : JSON.stringify(datos)) }); }
    catch { throw Error('No hay conexión con el bot.'); }
    if (r.status === 401) { E = null; O.fin(); throw Error('La sesión terminó.'); }
    if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'El bot no contestó bien. Prueba otra vez.');
    return r;
  }
  const aviso = t => { document.querySelector('.sc-aviso')?.remove(); clearTimeout(tAviso); const n = document.createElement('div'); n.className = 'sc-aviso'; n.setAttribute('role', 'status'); n.textContent = t; document.body.append(n); tAviso = setTimeout(() => n.remove(), t.length > 45 ? 6500 : 3500); };

  // ---------- Lista ----------
  const borrarBt = c => `<button class="btn ${seguro === c ? '' : 'b'}" data-sc="borrar" data-v="${esc(c)}">${seguro === c ? '¿Seguro?' : 'Borrar'}</button>`;
  const ficha = x => `<article class="sc-ficha"><div class="sc-foto"><img src="${BASE}plantilla?cmd=${encodeURIComponent(x.cmd)}" alt="Sticker !${esc(x.cmd)}" loading="lazy"></div><h3>!${esc(x.cmd)}</h3><div class="acts"><button class="btn b" data-sc="editar" data-v="${esc(x.cmd)}">Editar</button>${borrarBt(x.cmd)}</div></article>`;
  const nuevo = (p = '') => `<button class="sc-ficha sc-nuevo" data-sc="nuevo" data-v="${esc(p)}"><b>+</b>Crear sticker</button>`;
  function lista() {
    if (!L) return `<p class="none">${esc(error || 'Abriendo el editor…')}</p>`;
    if (!O.admin) {
      const lleno = L.max && L.lista.length >= L.max;
      return `<div class="head"><div><h1>${L.nombre ? `Hola, ${esc(L.nombre)}` : 'Tus stickers'}</h1><p>${L.lista.length ? `Úsalos en el grupo: <b>!${esc(L.lista[0].cmd)} tu texto</b>` : 'Pon tu personaje, elige un globo y estrena tu propio comando.'}</p></div></div><div class="sc-lista">${lleno ? '' : nuevo()}${L.lista.map(ficha).join('')}</div>${L.max ? `<p class="none">${L.lista.length} de ${L.max} stickers</p>` : ''}`;
    }
    const q = filtro.toLowerCase(), casa = (p, xs) => !q || [p?.nombre, ...(p?.ids || []), ...xs.map(x => x.cmd)].some(t => String(t || '').toLowerCase().includes(q));
    const de = id => L.lista.filter(x => x.dueno === id), sueltos = de(null);
    return `<div class="head"><div><h1>Stickers custom</h1><p>${L.perfiles.length} perfil${L.perfiles.length === 1 ? '' : 'es'} y ${L.lista.length} sticker${L.lista.length === 1 ? '' : 's'}. Cada persona crea los suyos con !scustom.</p></div></div>
<label class="find" style="margin-top:16px"><input data-sc-filtro type="search" placeholder="Buscar persona, número o sticker" aria-label="Buscar persona, número o sticker" value="${esc(filtro)}"></label>
${casa(null, sueltos) ? `<section class="sc-perfil"><header><div><h2>Sin perfil</h2><small>Los de antes y los que crees aquí</small></div></header><div class="sc-lista">${nuevo()}${sueltos.map(ficha).join('')}</div></section>` : ''}
${L.perfiles.filter(p => casa(p, de(p.id))).map(p => `<section class="sc-perfil"><header><div><h2>${esc(p.nombre || 'Sin nombre')}${p.bloqueado ? ' <span class="tag o">Bloqueado</span>' : ''}</h2><small>${esc(p.ids.join(' · '))}</small></div><button class="btn b" data-sc="bloquear" data-v="${esc(p.id)}">${p.bloqueado ? 'Desbloquear' : 'Bloquear'}</button></header><div class="sc-lista">${nuevo(p.id)}${de(p.id).map(ficha).join('')}</div></section>`).join('')}`;
  }

  // ---------- Diseño ----------
  const ver = p => p.split('.').reduce((o, k) => o[k], E.d);
  const poner = (p, x) => { const k = p.split('.'), l = k.pop(); (k.length ? ver(k.join('.')) : E.d)[l] = x; };
  const completa = () => E.d.tipo === 'completa';
  const medidas = () => (completa() ? [1000, 1000 / (E.asp || 1.5)] : G.LIENZOS[E.d.lienzo].slice(1));
  const url = (r, limpia) => { const v = E.img[r]; return v ? `${BASE}imagen?${v === true ? `cmd=${encodeURIComponent(E.ant)}&ranura=${r}` : `id=${v}`}${limpia ? '&limpia=1' : ''}` : ''; };
  const pct = x => `${Math.round(x * 100)} %`;
  const FMT = { 'capa.giro': x => `${Math.round(x)}°`, 'estilo.max': x => `${Math.round(x)}`, 'estilo.interlinea': x => (+x).toLocaleString('es', { maximumFractionDigits: 2 }), 'globo.grosor': x => `${Math.round(x / 0.03 * 100)} %` };
  const rango = (p, t, a, b, paso, c = '') => `<label class="sc-c ${c}">${t}<output data-o="${p}">${(FMT[p] || pct)(ver(p))}</output><input type="range" data-e="${p}" min="${a}" max="${b}" step="${paso}" value="${ver(p)}"></label>`;
  const marca = (p, t) => `<label class="sc-k w"><input type="checkbox" data-e="${p}" ${ver(p) ? 'checked' : ''}>${t}</label>`;
  const elegir = (p, t, o, c = '') => `<label class="sc-c ${c}">${t}<select data-e="${p}">${o.map(([k, n]) => `<option value="${k}" ${ver(p) === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const color = (p, t) => `<div class="sc-c w" role="group" aria-label="${t}">${t}<div class="sc-col">${COLORES.map(c => `<button data-sc="color" data-p="${p}" data-v="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${ver(p) === c}"></button>`).join('')}<label title="Otro color"><input type="color" data-e="${p}" value="${ver(p)}" aria-label="${t}: otro color"></label></div></div>`;
  const opcion = (p, v, dibujo, t) => `<button data-sc="poner" data-p="${p}" data-v="${v}" aria-pressed="${ver(p) === v}">${dibujo}${t}</button>`;
  const muestraGlobo = (forma, cola) => G.globo({ globo: { forma, x: 0.04, y: 0.05, w: 0.92, h: cola === 'no' ? 0.9 : 0.68, linea: '#333333', grosor: 0.025, sombra: false, relleno: { tipo: 'color', color: '#ffffff' }, cola: { tipo: cola, x: 0.7, y: 0.97 } } }, 124, 96, {}, `m-${forma}-${cola}`) || '<span class="nada"></span>';
  const muestraFondo = (p, tipo) => {
    const f = { ...ver(p), tipo, escala: 1.6 };
    if (f.color === f.color2) f.color2 = f.color === '#ffffff' ? '#ffd0dc' : '#ffffff';
    return tipo === 'nada' ? '<span class="nada"></span>' : tipo === 'imagen' && !E.img[p === 'fondo' ? 'fondo' : 'globo'] ? '<svg viewBox="0 0 62 48" aria-hidden="true"><rect width="62" height="48" fill="#cdeefb"/><circle cx="46" cy="14" r="6" fill="#ffd45e"/><path d="M4 44 24 20 38 36 46 28 60 44Z" fill="#5aa9c9"/></svg>'
      : G.fondo({ fondo: f }, 124, 96, { fondo: url(p === 'fondo' ? 'fondo' : 'globo') }, `r-${p.replace('.', '')}-${tipo}`);
  };
  const subirBt = (r, t) => `<label class="sc-subir" data-suelta="${r}">${t}<small>PNG, JPG o WebP, hasta 8 MB</small><input type="file" data-subir="${r}" accept="image/png,image/jpeg,image/webp"></label>`;
  const rellenos = (p, ranura, conNada) => `<div class="sc-op">${Object.entries(G.RELLENOS).filter(([k]) => k !== 'nada' || conNada).map(([k, n]) => opcion(`${p}.tipo`, k, muestraFondo(p, k), n)).join('')}</div>${ver(`${p}.tipo`) === 'nada' ? '' : `<div class="sc-g">${ver(`${p}.tipo`) === 'imagen' ? `<div class="w">${subirBt(ranura, E.img[ranura] ? 'Cambiar la imagen' : 'Subir la imagen')}</div>` : `${color(`${p}.color`, 'Color')}${ver(`${p}.tipo`) === 'color' ? '' : color(`${p}.color2`, 'Segundo color')}${['color', 'degradado', 'diagonal', 'centro'].includes(ver(`${p}.tipo`)) ? '' : rango(`${p}.escala`, 'Tamaño del dibujo', 0.5, 2.5, 0.05, 'w')}`}</div>`}`;

  const P = {
    personaje: () => (completa()
      ? `<h3>Imagen</h3><div class="sc-g"><div class="w">${subirBt('capa', 'Cambiar la imagen')}</div>${marca('capa.espejo', 'Voltear')}${marca('transparente', 'Quitar el fondo blanco')}</div><p class="none">Este sticker es de antes del editor: usa la imagen entera, con el globo que ya trae.</p>`
      : `<h3>Tu personaje</h3><div class="sc-g"><div class="w">${subirBt('capa', E.img.capa ? 'Cambiar la imagen' : 'Subir una imagen')}</div>${E.img.capa ? `${rango('capa.w', 'Tamaño', 0.05, 1.5, 0.005)}${rango('capa.giro', 'Girar', -180, 180, 1)}${marca('capa.sinFondo', 'Quitar el fondo blanco')}${marca('capa.espejo', 'Voltear')}${marca('capa.delante', 'Delante del globo')}<button class="btn b w" data-sc="sinpersonaje">Quitar el personaje</button>` : ''}</div>
<h3>Acomodo rápido</h3><div class="sc-op txt">${ACOMODOS.map((a, i) => `<button data-sc="acomodo" data-v="${i}">${a[0]}</button>`).join('')}</div>`),
    globo: () => `<h3>Forma</h3><div class="sc-op">${Object.entries(G.FORMAS).map(([k, f]) => opcion('globo.forma', k, muestraGlobo(k, 'no'), f[0])).join('')}</div>${E.d.globo.forma === 'ninguno' ? '' : `<h3>Punta</h3><div class="sc-op">${Object.entries(G.COLAS).map(([k, n]) => opcion('globo.cola.tipo', k, muestraGlobo('redondo', k), n)).join('')}</div><h3>Por dentro</h3>${rellenos('globo.relleno', 'globo')}<h3>Línea</h3><div class="sc-g">${color('globo.linea', 'Color de la línea')}${rango('globo.grosor', 'Grosor', 0, 0.03, 0.001, 'w')}${marca('globo.sombra', 'Sombra')}</div>`}`,
    fondo: () => `<h3>Detrás del globo</h3>${rellenos('fondo', 'fondo', true)}<h3>Formato</h3><div class="sc-op txt">${Object.entries(G.LIENZOS).map(([k, l]) => opcion('lienzo', k, '', l[0])).join('')}</div>`,
    texto: () => `<h3>Probar con</h3><div class="sc-op txt">${[['texto', 'Texto'], ['ambos', 'Texto y foto'], ['sola', 'Foto o sticker solo']].map(([k, n]) => `<button data-sc="prueba" data-v="${k}" aria-pressed="${E.prueba === k}">${n}</button>`).join('')}</div>
${E.prueba === 'sola' ? `<p class="none">Así queda si respondes a una foto o sticker sin escribir nada. Mueve el cuadro y cambia su tamaño.</p>${E.d.estilo.sola ? '<button class="btn b" data-sc="sinsola">Volver a llenar el globo</button>' : ''}` : `<input class="t" data-sc-texto maxlength="500" style="margin-top:8px" aria-label="Texto de prueba" value="${esc(E.texto)}">`}
<h3>Letra</h3><div class="sc-g">${elegir('estilo.fuente', 'Tipo de letra', L.fuentes, 'w')}${color('estilo.color', 'Color')}${rango('estilo.grosor', 'Borde de la letra', 0, 0.3, 0.01, 'w')}${E.d.estilo.grosor ? color('estilo.borde', 'Color del borde') : ''}${marca('estilo.mayus', 'Todo en mayúsculas')}</div>
<details ${E.mas ? 'open' : ''} data-sc-mas><summary>Más ajustes</summary><div class="sc-g">${elegir('estilo.alinear', 'Alinear', [['izquierda', 'Izquierda'], ['centro', 'Centro'], ['derecha', 'Derecha']])}${elegir('estilo.vertical', 'Altura', [['arriba', 'Arriba'], ['centro', 'Centro'], ['abajo', 'Abajo']])}${rango('estilo.max', 'Tamaño máximo', 20, 400, 5)}${rango('estilo.interlinea', 'Entre líneas', 0.8, 2, 0.05)}${rango('estilo.margen', 'Margen', 0, 0.2, 0.005, 'w')}${rango('estilo.media', 'Espacio para la foto respondida', 0.2, 0.8, 0.01, 'w')}${marca('estilo.mediaArriba', 'Foto arriba y texto abajo')}</div></details>`,
    guardar: () => { const pre = prefijo(); return `<h3>Nombre del comando</h3><label class="sc-nom">!${pre}<input class="t" data-sc-nombre maxlength="${L.maxLetras - pre.length}" autocapitalize="none" autocomplete="off" spellcheck="false" aria-label="Nombre del comando" placeholder="miau" value="${esc(E.cmd)}"></label><p class="none">Solo letras. Lo usarás así: <b>!${pre}<span data-sc-ej>${esc(E.cmd || 'miau')}</span> hola a todos</b>. Con $m separas el texto de arriba y el de abajo.</p>`; },
  };
  const prefijo = () => (L.prefijo && (!E.ant || E.ant.startsWith(L.prefijo)) ? L.prefijo : '');
  const tabs = () => (completa() ? TABS.filter(t => ['personaje', 'texto', 'guardar'].includes(t[0])) : TABS);

  const editorHtml = () => `<div class="head"><div><h1>${E.ant ? `Editar !${esc(E.ant)}` : 'Sticker nuevo'}</h1></div><button class="btn b" data-sc="salir">${E.salir ? '¿Salir sin guardar?' : 'Volver'}</button></div>
<div class="sc-ed"><div class="sc-vista"><div class="sc-marco"><div class="sc-lienzo" data-suelta="capa"><div class="l f"></div><img class="l c" alt="" hidden><div class="l g"></div><img class="l t" alt="Texto del sticker" hidden><div class="guias"></div></div></div><p class="sc-pista"></p>
<div class="sc-bar"><button class="btn b" data-sc="atras" aria-label="Deshacer">↶</button><button class="btn b" data-sc="adelante" aria-label="Rehacer">↷</button><button class="btn g" data-sc="guardar">Guardar</button></div></div>
<div><div class="sc-tabs" role="tablist">${tabs().map(([k, n]) => `<button role="tab" data-sc="tab" data-v="${k}">${n}</button>`).join('')}</div><section class="sc-panel" role="tabpanel"></section></div></div>`;

  function panel() {
    const n = $('.sc-panel');
    if (!n) return;
    n.innerHTML = P[E.tab]();
    for (const b of N.querySelectorAll('[role=tab]')) b.setAttribute('aria-selected', b.dataset.v === E.tab);
    $('.sc-pista').textContent = moviendoSola() ? 'Arrastra la foto. El círculo azul cambia su tamaño.' : PISTAS[E.tab];
  }
  // Pinta el sticker en la página con el mismo dibujo que usa el bot
  function escena(soloCajas) {
    const l = $('.sc-lienzo');
    if (!l) return;
    const d = E.d, [W, H] = medidas(), c = d.capa, img = l.querySelector('.c');
    l.style.aspectRatio = `${W}/${H}`;
    l.style.setProperty('--p', W / H);
    if (soloCajas !== 'capa' && !completa()) {
      if (!soloCajas) l.querySelector('.f').innerHTML = G.fondo(d, W, H, { fondo: d.fondo.tipo === 'imagen' ? url('fondo') : '' }, 'e');
      l.querySelector('.g').innerHTML = G.globo(d, W, H, { globo: d.globo.relleno.tipo === 'imagen' ? url('globo') : '' }, 'e');
    }
    img.hidden = !E.img.capa;
    if (E.img.capa) {
      const src = url('capa', completa() ? d.transparente : c.sinFondo);
      if (img.getAttribute('src') !== src) img.src = src;
      img.style.cssText = completa() ? `inset:0;width:100%;height:100%;${c.espejo ? 'scale:-1 1' : ''}` : `left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.w * W / E.asp / H * 100}%;rotate:${c.giro}deg;${c.espejo ? 'scale:-1 1;' : ''}z-index:${c.delante ? 1 : 0}`;
    }
    l.querySelector('.g').style.zIndex = 0;
    l.querySelector('.t').style.zIndex = 2;
    guias(W, H);
    if (N.querySelector('[data-sc=atras]')) { $('[data-sc=atras]').disabled = E.pos < 1; $('[data-sc=adelante]').disabled = E.pos >= E.hist.length - 1; }
  }
  const CAJAS = { capa: 'Personaje', globo: 'Globo', interior: 'Texto', sola: 'Foto o sticker solo' };
  const moviendoSola = () => E.tab === 'texto' && E.prueba === 'sola';
  const zonaTexto = () => (completa() ? E.d.interior : G.interior(E.d.globo));
  const cajaDe = k => (k === 'cola' ? E.d.globo.cola : k !== 'sola' ? E.d[k] : E.d.estilo.sola ? G.cajaSola(zonaTexto(), E.d.estilo.sola) : zonaTexto());
  function guias(W, H) {
    const d = E.d, g = $('.guias'), foco = document.activeElement?.dataset?.b, cajas = [];
    if (moviendoSola()) cajas.push(['sola', cajaDe('sola')]);
    else if (completa()) { if (E.tab === 'texto') cajas.push(['interior', d.interior]); }
    else if (E.tab !== 'texto' && E.tab !== 'guardar' && E.tab !== 'fondo') {
      const personaje = E.img.capa ? ['capa', { ...d.capa, h: d.capa.w * W / E.asp / H }] : null;
      cajas.push(...(E.sel === 'capa' ? [['globo', d.globo], personaje] : [personaje, ['globo', d.globo]]).filter(Boolean));
    }
    g.style.cssText = 'position:absolute;inset:0;z-index:3';
    g.innerHTML = cajas.map(([k, c]) => `<div class="sc-caja ${E.sel === k || k === 'interior' || k === 'sola' ? 'on' : ''}" data-b="${k}" tabindex="0" role="group" aria-label="${CAJAS[k]}. Se mueve con las flechas; con Mayús cambia el tamaño" style="left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%;${k === 'capa' && c.giro ? `rotate:${c.giro}deg` : ''}"><i></i></div>`).join('')
      + (cajas.some(c => c[0] === 'globo') && E.sel === 'globo' && d.globo.cola.tipo !== 'no' && d.globo.forma !== 'ninguno' ? `<div class="sc-cola" data-b="cola" tabindex="0" role="group" aria-label="Punta del globo. Se mueve con las flechas" style="left:${d.globo.cola.x * 100}%;top:${d.globo.cola.y * 100}%"></div>` : '')
      + (!completa() && !E.img.capa && E.tab === 'personaje' ? `<label class="sc-vacio" style="left:${d.capa.x * 100}%;top:${d.capa.y * 100}%;width:${d.capa.w * 100}%;height:${Math.min(1 - d.capa.y - 0.02, d.capa.w * W / H * 0.9) * 100}%">Toca para poner<br>tu personaje<input type="file" data-subir="capa" accept="image/png,image/jpeg,image/webp"></label>` : '');
    if (foco) g.querySelector(`[data-b=${foco}]`)?.focus({ preventScroll: true });
  }
  const imagenes = () => ({ ...E.img });
  function texto(ms = 250) {
    clearTimeout(reloj);
    reloj = setTimeout(async () => {
      const e = E, n = ++pide;
      if (!e) return;
      try {
        const u = URL.createObjectURL(await (await pedir('texto', { diseno: e.d, imagenes: imagenes(), anterior: e.ant, texto: e.prueba === 'sola' ? '' : e.texto, media: e.prueba !== 'texto' })).blob());
        const t = $('.sc-lienzo .t');
        if (n !== pide || E !== e || !t) return URL.revokeObjectURL(u);
        if (e.url) URL.revokeObjectURL(e.url);
        e.url = u; t.src = u; t.hidden = false; t.style.translate = t.style.opacity = '';
      } catch (x) { if (n === pide && E === e) aviso(x.message); }
    }, ms);
  }
  const foto = () => JSON.stringify({ d: E.d, img: E.img, asp: E.asp });
  function paso() { const f = foto(); if (f === E.hist[E.pos]) return; E.hist = [...E.hist.slice(0, E.pos + 1), f].slice(-60); E.pos = E.hist.length - 1; escena(); }
  function mover(k) { E.pos += k; Object.assign(E, JSON.parse(E.hist[E.pos])); panel(); escena(); texto(0); }
  const cambio = () => { paso(); panel(); escena(); texto(); };
  const sucio = () => !!E && (E.pos > 0 || E.cmd !== E.cmd0);

  const aspecto = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth / i.naturalHeight); i.onerror = () => ok(0); i.src = src; });
  async function abrir(cmd, perfil) {
    const x = cmd && L.lista.find(y => y.cmd === cmd), d = copia(x ? x.diseno : L.nuevo);
    const conPrefijo = x && L.prefijo && cmd.startsWith(L.prefijo), nombre = x ? (conPrefijo ? cmd.slice(L.prefijo.length) : cmd) : '';
    const e = E = { d, ant: x ? cmd : null, perfil: perfil || null, cmd: nombre, cmd0: nombre, img: { capa: null, globo: null, fondo: null }, asp: 1, texto: '¡Hola! Este es mi sticker', prueba: 'texto', tab: 'personaje', sel: 'capa', hist: [], pos: 0, url: '' };
    if (x) {
      if (d.tipo !== 'completa') { e.img.globo = d.globo.relleno.tipo === 'imagen' || null; e.img.fondo = d.fondo.tipo === 'imagen' || null; }
      e.img.capa = true;
      const asp = await aspecto(url('capa'));
      if (E !== e) return;
      if (asp) e.asp = asp; else e.img.capa = null;
    }
    e.hist = [foto()];
    dibujar();
    scrollTo(0, 0);
    texto(0);
  }
  function salir() { clearTimeout(reloj); pide++; if (E?.url) URL.revokeObjectURL(E.url); E = null; seguro = ''; dibujar(); scrollTo(0, 0); }
  // Coloca la imagen centrada en (cx, cy) ocupando como mucho mw × mh del sticker
  const encajar = ([cx, cy, mw, mh]) => { const [W, H] = medidas(), w = Math.min(mw, mh * H * E.asp / W); Object.assign(E.d.capa, { w, x: cx - w / 2, y: cy - w * W / E.asp / H / 2 }); };
  async function subir(archivo, ranura) {
    if (!archivo || !E) return;
    if (archivo.size > 8 * 2 ** 20) return aviso('La imagen pesa demasiado (máximo 8 MB)');
    const e = E;
    aviso('Subiendo la imagen…');
    try {
      const j = await (await pedir('imagen', archivo, true)).json();
      if (E !== e) return;
      const antes = e.img.capa;
      e.img[ranura] = j.id;
      if (ranura === 'capa') {
        const { x, y, w } = e.d.capa, [W, H] = medidas(), alto = w * W / e.asp / H;
        e.asp = j.w / j.h;
        if (!completa()) {
          encajar(antes ? [x + w / 2, y + alto / 2, w, alto] : [0.5, 0.75, 0.6, 0.48]);
          e.d.capa.sinFondo = j.fondoBlanco;
          e.sel = 'capa'; e.tab = 'personaje';
        }
      } else if (ranura === 'globo') e.d.globo.relleno.tipo = 'imagen'; else e.d.fondo.tipo = 'imagen';
      cambio();
      aviso(ranura !== 'capa' || completa() ? 'Imagen lista' : j.fondoBlanco ? 'Lista. Le quité el fondo blanco; ahora arrástrala' : 'Lista. Ahora arrástrala a su sitio');
    } catch (x) { aviso(x.message); }
  }
  async function guardar() {
    if (!E.cmd.trim()) { E.tab = 'guardar'; panel(); escena(); $('[data-sc-nombre]').focus(); return aviso('Ponle un nombre a tu sticker'); }
    const b = $('[data-sc=guardar]'), cmd = prefijo() + E.cmd.trim().toLowerCase();
    b.disabled = true; b.textContent = 'Guardando…';
    try {
      L = await (await pedir('guardar', { cmd, anterior: E.ant, perfil: E.perfil, imagenes: imagenes(), diseno: E.d })).json();
      salir();
      aviso(`Listo. Escribe !${cmd} y tu texto en el grupo`);
    } catch (x) { aviso(x.message); if ($('[data-sc=guardar]')) { b.disabled = false; b.textContent = 'Guardar'; } }
  }
  async function enLista(ruta, datos, dicho) { seguro = ''; try { L = await (await pedir(ruta, datos)).json(); aviso(dicho); } catch (x) { aviso(x.message); } dibujar(); }

  function dibujar() {
    if (!N?.isConnected) return;
    N.innerHTML = E ? editorHtml() : lista();
    if (E) { panel(); escena(); if (E.url) { const t = $('.sc-lienzo .t'); t.src = E.url; t.hidden = false; } }
  }

  // ---------- Gestos ----------
  function ajustar(k, o, dx, dy, tam) {
    if (k === 'cola') return Object.assign(E.d.globo.cola, { x: lim(o.x + dx, 0, 1), y: lim(o.y + dy, 0, 1) });
    const c = k === 'sola' ? copia(o) : E.d[k];
    if (k === 'capa') return tam ? (c.w = lim(o.w + dx, 0.05, 1.5)) : Object.assign(c, { x: lim(o.x + dx, -o.w * 0.8, 1 - o.w * 0.2), y: lim(o.y + dy, -0.9, 0.95) });
    if (tam) { c.w = lim(o.w + dx, 0.12, 1 - o.x); c.h = lim(o.h + dy, 0.1, 1 - o.y); } else { c.x = lim(o.x + dx, 0, 1 - o.w); c.y = lim(o.y + dy, 0, 1 - o.h); }
    if (k === 'sola') { const z = zonaTexto(); E.d.estilo.sola = { x: (c.x - z.x) / z.w, y: (c.y - z.y) / z.h, w: c.w / z.w, h: c.h / z.h }; }
  }
  const origen = k => copia(cajaDe(k));
  const conTexto = k => ['globo', 'interior', 'sola'].includes(k); // al moverlo cambia lo que dibuja el bot
  function alBajar(e) {
    const b = e.target.closest?.('[data-b]');
    if (!E || !b || e.button) return;
    e.preventDefault();
    const k = b.dataset.b, s = $('.sc-lienzo').getBoundingClientRect(), tam = e.target.tagName === 'I';
    if (k === 'capa' || k === 'globo') { const tab = k === 'capa' ? 'personaje' : 'globo'; E.sel = k; if (E.tab !== tab) { E.tab = tab; panel(); } }
    arr = { k, o: origen(k), x: e.clientX, y: e.clientY, s, tam, puntero: e.pointerId };
    escena();
    $(`[data-b=${k}]`)?.focus({ preventScroll: true });
  }
  function alMover(e) {
    if (!arr || !E || e.pointerId !== arr.puntero) return;
    const dx = (e.clientX - arr.x) / arr.s.width, dy = (e.clientY - arr.y) / arr.s.height;
    ajustar(arr.k, arr.o, dx, dy, arr.tam);
    escena(arr.k);
    const t = $('.sc-lienzo .t');
    if (conTexto(arr.k)) { if (arr.tam) t.style.opacity = 0.35; else t.style.translate = `${(cajaDe(arr.k).x - arr.o.x) * arr.s.width}px ${(cajaDe(arr.k).y - arr.o.y) * arr.s.height}px`; }
  }
  function alSoltar() { if (!arr) return; const k = arr.k; arr = null; if (!E) return; paso(); panel(); escena(); if (conTexto(k)) texto(0); }

  function alPulsar(e) {
    const b = e.target.closest('[data-sc]');
    if (!b || !N.contains(b)) return;
    const a = b.dataset.sc, x = b.dataset.v;
    if (a === 'nuevo') return abrir(null, x);
    if (a === 'editar') return abrir(x);
    if (a === 'borrar') { if (seguro !== x) { seguro = x; return dibujar(); } return enLista('borrar', { cmd: x }, `!${x} borrado`); }
    if (a === 'bloquear') { const si = !L.perfiles.find(p => p.id === x).bloqueado; return enLista('bloquear', { perfil: x, si }, si ? 'Ya no puede entrar al editor. Sus stickers siguen funcionando' : 'Ya puede volver a entrar'); }
    if (!E) return;
    if (a === 'tab') { E.tab = x; if (x === 'personaje') E.sel = 'capa'; if (x === 'globo') E.sel = 'globo'; panel(); escena(); }
    if (a === 'poner') {
      const p = b.dataset.p;
      if (p === 'globo.forma' && (x === 'nube') !== (E.d.globo.forma === 'nube') && ['punta', 'burbujas'].includes(E.d.globo.cola.tipo)) E.d.globo.cola.tipo = x === 'nube' ? 'burbujas' : 'punta';
      poner(p, x); cambio();
      $(`[data-p="${p}"][data-v="${x}"]`)?.focus({ preventScroll: true });
    }
    if (a === 'color') { poner(b.dataset.p, x); cambio(); $(`[data-p="${b.dataset.p}"][data-v="${x}"]`)?.focus({ preventScroll: true }); }
    if (a === 'acomodo') { const [, lienzo, [gx, gy, w, h], [cx, cy], sitio] = ACOMODOS[x]; E.d.lienzo = lienzo; Object.assign(E.d.globo, { x: gx, y: gy, w, h }); Object.assign(E.d.globo.cola, { x: cx, y: cy }); encajar(sitio); cambio(); }
    if (a === 'prueba') { E.prueba = x; panel(); escena(); texto(0); $(`[data-sc=prueba][data-v=${x}]`)?.focus({ preventScroll: true }); }
    if (a === 'sinsola') { E.d.estilo.sola = null; cambio(); }
    if (a === 'sinpersonaje') { E.img.capa = null; cambio(); }
    if (a === 'atras') mover(-1);
    if (a === 'adelante') mover(1);
    if (a === 'guardar') guardar();
    if (a === 'salir') { if (sucio() && !E.salir) { E.salir = true; b.textContent = '¿Salir sin guardar?'; } else salir(); }
  }
  function alEscribir(e) {
    const t = e.target;
    if (!N.contains(t)) return;
    if ('scFiltro' in t.dataset) { filtro = t.value; const p = t.selectionStart; dibujar(); const n = $('[data-sc-filtro]'); n.focus(); n.setSelectionRange(p, p); return; }
    if (!E) return;
    if ('scTexto' in t.dataset) { E.texto = t.value; return texto(); }
    if ('scNombre' in t.dataset) { const v = t.value.replace(/[^\p{L}]/gu, ''); if (v !== t.value) t.value = v; E.cmd = v; $('[data-sc-ej]').textContent = v.toLowerCase() || 'miau'; return; }
    const p = t.dataset.e;
    if (!p) return;
    const [W, H] = medidas(), antes = p === 'capa.w' ? E.d.capa.w : 0;
    poner(p, t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value);
    if (antes) { const c = E.d.capa; c.x -= (c.w - antes) / 2; c.y -= (c.w - antes) * W / E.asp / H / 2; } // crece desde el centro
    const o = $(`[data-o="${p}"]`);
    if (o) o.textContent = (FMT[p] || pct)(+t.value);
    escena();
    if (/^(estilo|interior)/.test(p)) texto();
  }
  function alCambiar(e) {
    const t = e.target;
    if (!E || !N.contains(t)) return;
    if (t.dataset.subir) { subir(t.files[0], t.dataset.subir); t.value = ''; return; }
    if (t.dataset.e) { const y = scrollY; paso(); if (t.type === 'color' || t.dataset.e === 'estilo.grosor') { panel(); scrollTo(0, y); $(`[data-e="${t.dataset.e}"]`)?.focus({ preventScroll: true }); } }
  }
  function alTeclear(e) {
    const k = e.target.dataset?.b, m = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!E || !k || !m) return;
    e.preventDefault();
    ajustar(k, origen(k), ...m, e.shiftKey && k !== 'cola');
    paso(); escena();
    if (conTexto(k)) texto();
  }
  function alArrastrarArchivo(e) {
    if (!E || !N?.isConnected) return;
    e.preventDefault();
    if (e.type === 'drop' && e.dataTransfer.files[0]) subir(e.dataTransfer.files[0], e.target.closest?.('[data-suelta]')?.dataset.suelta || 'capa');
  }
  let escuchando = false;
  function escuchar() {
    if (escuchando) return;
    escuchando = true;
    const si = f => e => { if (N?.isConnected) f(e); };
    for (const [ev, f] of Object.entries({ click: alPulsar, input: alEscribir, change: alCambiar, keydown: alTeclear, pointerdown: alBajar, pointermove: alMover, pointerup: alSoltar, pointercancel: alSoltar })) document.addEventListener(ev, si(f));
    for (const ev of ['dragover', 'drop']) document.addEventListener(ev, alArrastrarArchivo);
    document.addEventListener('toggle', si(e => { if (E && e.target.dataset && 'scMas' in e.target.dataset) E.mas = e.target.open; }), true);
  }

  // opciones: { admin, fin() cuando se acaba la sesión }
  async function montar(nodo, opciones) {
    N = nodo; O = opciones; error = '';
    N.classList.add('sc');
    escuchar();
    dibujar();
    try { L = await (await pedir('lista')).json(); } catch (x) { error = x.message; }
    if (!E) dibujar();
  }
  return { montar, sucio };
})();
