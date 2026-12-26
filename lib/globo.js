const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const U = require('./utils');
const ff = require('./ffmpeg');
const { aSticker } = require('./sticker');
const AudioSticker = require('./audiosticker');
const Globos = require('../panel/globos');

// Plantilla completa (en U.PLANTILLAS_DIR): globo y personaje ya dibujados; el texto y el medio respondido van dentro del globo
// Área blanca interior del globo, en proporción al tamaño de la plantilla
const INTERIOR = { x: 0.07, y: 0.07, w: 0.42, h: 0.84 };
const PADDING = 24;
const MARGEN_MEDIA = 20;
// Cuadros por segundo al armar stickers animados; los cuadros se repiten según su duración original
const FPS_ANIMADO = 20;
// Ancho aproximado en em de cada letra en negrita: las anchas y las mayúsculas ocupan más
const ANCHO_CARACTER = c => {
  const cp = c.codePointAt(0);
  if (cp >= 0xff00 && cp <= 0xffef) return 1.0;
  if ('mwMW'.includes(c)) return 1.0;
  if (/[A-ZÑÁÉÍÓÚÜ]/.test(c)) return 0.8;
  if (c === ' ') return 0.35;
  if (/[iljtf.,:;'!|]/.test(c)) return 0.4;
  return 0.65;
};
const anchoTexto = texto => [...texto].reduce((total, c) => total + ANCHO_CARACTER(c), 0);
const PESO_EMOJI = 1.1;
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;
const TWEMOJI = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@latest/assets/72x72';
const SEPARADOR = '$m';

// Imágenes de emoji a color (Twemoji), descargadas una vez y guardadas en memoria
const cacheEmoji = new Map();

function escapar(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Separa el texto en trozos de texto y de emoji
function tokenizar(texto) {
  const tokens = [];
  let ultimo = 0;
  for (const m of texto.matchAll(EMOJI)) {
    if (m.index > ultimo) tokens.push({ tipo: 'texto', valor: texto.slice(ultimo, m.index) });
    tokens.push({ tipo: 'emoji', valor: m[0] });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < texto.length) tokens.push({ tipo: 'texto', valor: texto.slice(ultimo) });
  return tokens;
}

// Ancho aproximado en "caracteres" (un emoji ocupa casi dos letras)
function peso(texto) {
  return tokenizar(texto).reduce((total, t) => total + (t.tipo === 'emoji' ? PESO_EMOJI : anchoTexto(t.valor)), 0);
}

// Parte el texto en líneas de hasta maxCaracteres; si no caben en maxLineas, termina la última con "…"
// Parte una palabra en trozos que quepan en maxCaracteres (siempre avanza al menos un carácter)
function partirPalabra(palabra, maxCaracteres, medir = peso) {
  const chars = [...palabra];
  let trozo = '';
  for (const c of chars) {
    if (trozo && medir(trozo + c) > maxCaracteres) break;
    trozo += c;
  }
  return trozo;
}

function envolver(texto, maxCaracteres, maxLineas, medir = peso) {
  const lineas = [];
  let actual = '';
  for (const palabra of texto.split(/\s+/)) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (medir(candidata) <= maxCaracteres) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = '';
      let resto = palabra;
      while (medir(resto) > maxCaracteres) {
        const trozo = partirPalabra(resto, maxCaracteres, medir);
        lineas.push(trozo);
        resto = [...resto].slice([...trozo].length).join('');
      }
      actual = resto;
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > maxLineas) {
    lineas.length = maxLineas;
    const ultima = [...lineas[maxLineas - 1]].slice(0, -1).join('');
    lineas[maxLineas - 1] = ultima + '…';
  }
  return lineas;
}

// Busca el tamaño de letra más grande que quepa en el área disponible
function ajustarTexto(texto, anchoDisponible, altoDisponible, { medir = peso, max = 240, factor = 1.2 } = {}) {
  for (let fuente = Math.round(max); fuente >= 2; fuente -= 2) {
    const interlinea = Math.round(fuente * factor);
    const maxCaracteres = anchoDisponible / fuente;
    // Solo se aceptan tamaños donde ninguna palabra necesite partirse
    if (texto.split(/\s+/).some(p => medir(p) > maxCaracteres)) continue;
    const lineas = envolver(texto, maxCaracteres, Infinity, medir);
    const alto = (lineas.length - 1) * interlinea + fuente;
    if (alto <= altoDisponible) return { fuente, interlinea, lineas };
  }
  const fuente = 2;
  const interlinea = Math.round(fuente * factor);
  return { fuente, interlinea, lineas: envolver(texto, anchoDisponible / fuente, Infinity, medir) };
}

// PNG de Twemoji para un emoji (null si no se puede descargar)
async function imagenEmoji(emoji) {
  const codigo = [...emoji].map(c => c.codePointAt(0).toString(16)).filter(h => h !== 'fe0f').join('-');
  if (cacheEmoji.has(codigo)) return cacheEmoji.get(codigo);
  let imagen = null;
  try {
    const res = await fetch(`${TWEMOJI}/${codigo}.png`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) imagen = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.warn('[SAORI] no pude descargar el emoji', codigo, e.message);
  }
  cacheEmoji.set(codigo, imagen);
  return imagen;
}

// ---------- Texto con el estilo del editor web ----------
// Letras que se pueden elegir: tipografías instaladas en el servidor
const FUENTES = {
  clasica: { nombre: 'Clásica', familia: 'sans-serif', grosor: 700 },
  gruesa: { nombre: 'Gruesa', familia: 'Lato', grosor: 900 },
  redonda: { nombre: 'Redonda', familia: 'Quicksand', grosor: 700 },
  moderna: { nombre: 'Moderna', familia: 'URW Gothic', grosor: 600 },
  estrecha: { nombre: 'Estrecha', familia: 'Nimbus Sans Narrow', grosor: 700 },
  libro: { nombre: 'De libro', familia: 'C059', grosor: 700 },
  cursiva: { nombre: 'Cursiva', familia: 'Z003', grosor: 500 },
  maquina: { nombre: 'Máquina de escribir', familia: 'Nimbus Mono PS', grosor: 700 },
};
const atributos = f => `font-family="${FUENTES[f].familia}, sans-serif" font-weight="${FUENTES[f].grosor}"`;
const TAM_MEDIDA = 50;
const REPETIR = 10;
const anchos = new Map(); // fuente + letra → ancho real en em

// Mide cada letra dibujándola con el mismo motor que hace el sticker (una sola imagen para todas las que falten)
async function medirLetras(texto, fuente) {
  const todas = [...new Set(tokenizar(texto).filter(t => t.tipo === 'texto').flatMap(t => [...t.valor]))].filter(c => !anchos.has(fuente + c));
  for (let i = 0; i < todas.length; i += 40) await medirTanda(todas.slice(i, i + 40), fuente); // en tandas: una imagen enorme fallaría
}

async function medirTanda(faltan, fuente) {
  const filas = ['', ...faltan];
  const paso = TAM_MEDIDA * 2, W = TAM_MEDIDA * REPETIR * 2 + 100;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${paso * filas.length}">${filas.map((c, i) => `<text xml:space="preserve" x="10" y="${i * paso + TAM_MEDIDA * 1.4}" ${atributos(fuente)} font-size="${TAM_MEDIDA}">|${escapar(c.repeat(REPETIR))}|</text>`).join('')}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  const finales = filas.map((_, i) => {
    let fin = 0;
    for (let y = i * paso; y < (i + 1) * paso; y++) for (let x = info.width - 1; x > fin; x--) if (data[y * info.width + x] > 40) { fin = x; break; }
    return fin;
  });
  faltan.forEach((c, i) => anchos.set(fuente + c, Math.max(0, finales[i + 1] - finales[0]) / REPETIR / TAM_MEDIDA));
}

const medidor = fuente => texto => tokenizar(texto).reduce((total, t) => total + (t.tipo === 'emoji' ? PESO_EMOJI : [...t.valor].reduce((n, c) => n + anchos.get(fuente + c), 0)), 0);

async function capasConEstilo(original, { x: x0, y: y0, w, h }, ancho, alto, e) {
  const texto = e.mayus ? original.toLocaleUpperCase('es') : original;
  await medirLetras(`${texto} …`, e.fuente);
  const medir = medidor(e.fuente);
  const margen = Math.round(e.margen * w);
  const dw = Math.max(1, w - margen * 2), dh = Math.max(1, h - margen * 2);
  // El borde también ocupa sitio
  const { fuente, interlinea, lineas } = ajustarTexto(texto, dw * 0.98, dh, { medir: t => medir(t) + e.grosor, max: e.max, factor: e.interlinea });
  const altoTexto = (lineas.length - 1) * interlinea + fuente;
  const sobra = Math.max(0, dh - altoTexto);
  const inicio = y0 + margen + sobra * { arriba: 0, centro: 0.5, abajo: 1 }[e.vertical] + fuente * 0.8;
  const emojis = [...new Set(lineas.flatMap(l => tokenizar(l).filter(t => t.tipo === 'emoji').map(t => t.valor)))];
  const imagenes = new Map(await Promise.all(emojis.map(async m => [m, await imagenEmoji(m)])));
  const tamano = Math.round(fuente * PESO_EMOJI);
  const trazo = e.grosor ? ` stroke="${e.borde}" stroke-width="${(fuente * e.grosor).toFixed(1)}" stroke-linejoin="round" paint-order="stroke"` : '';
  const textos = [], capas = [];
  for (const [i, linea] of lineas.entries()) {
    const base = Math.round(inicio + i * interlinea);
    let x = x0 + margen + (dw - medir(linea) * fuente) * { izquierda: 0, centro: 0.5, derecha: 1 }[e.alinear];
    for (const t of tokenizar(linea)) {
      const png = t.tipo === 'emoji' && imagenes.get(t.valor);
      if (png) capas.push({ input: await sharp(png).resize(tamano, tamano).png().toBuffer(), left: Math.round(x), top: Math.round(base - tamano * 0.85) });
      else textos.push(`<text xml:space="preserve" x="${Math.round(x)}" y="${base}" ${t.tipo === 'emoji' ? 'font-family="Noto Color Emoji, sans-serif"' : atributos(e.fuente)} font-size="${fuente}" fill="${e.color}"${trazo}>${escapar(t.valor)}</text>`);
      x += medir(t.valor) * fuente;
    }
  }
  return [{ input: Buffer.from(`<svg width="${ancho}" height="${alto}" xmlns="http://www.w3.org/2000/svg">${textos.join('')}</svg>`), top: 0, left: 0 }, ...capas];
}

// Capas (SVG de letras + PNG de emojis) del texto centrado dentro de un bloque del globo. estilo: el del editor web, opcional
async function capasDeTexto(texto, bloque, ancho, alto, estilo) {
  if (!texto) return [];
  if (estilo) return capasConEstilo(texto, bloque, ancho, alto, estilo);
  const { x: x0, y: y0, w, h } = bloque;
  const { fuente, interlinea, lineas } = ajustarTexto(texto, w - PADDING * 2, h - PADDING * 2);
  const altoTexto = (lineas.length - 1) * interlinea + fuente;
  const inicioY = y0 + PADDING + Math.max(0, (h - PADDING * 2 - altoTexto) / 2) + fuente;
  const tamanoEmoji = Math.round(fuente * 1.1);

  const emojis = new Set(lineas.flatMap(l => tokenizar(l).filter(t => t.tipo === 'emoji').map(t => t.valor)));
  const imagenes = new Map();
  await Promise.all([...emojis].map(async e => imagenes.set(e, await imagenEmoji(e))));

  const textos = [];
  const capas = [];
  for (const [i, linea] of lineas.entries()) {
    const baseline = Math.round(inicioY + i * interlinea);
    const tokens = tokenizar(linea);
    if (!tokens.some(t => t.tipo === 'emoji')) {
      // Sin emojis se centra con el ancho real del texto (text-anchor), no con la estimación
      textos.push(`<text x="${Math.round(x0 + w / 2)}" y="${baseline}" text-anchor="middle" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(linea)}</text>`);
      continue;
    }
    const anchoLinea = tokens.reduce((total, t) => total + (t.tipo === 'emoji' ? tamanoEmoji : anchoTexto(t.valor) * fuente), 0);
    let x = x0 + w / 2 - anchoLinea / 2;
    for (const t of tokens) {
      if (t.tipo === 'texto') {
        textos.push(`<text x="${Math.round(x)}" y="${baseline}" font-family="sans-serif" font-size="${fuente}" font-weight="bold" fill="black">${escapar(t.valor)}</text>`);
        x += anchoTexto(t.valor) * fuente;
      } else if (imagenes.get(t.valor)) {
        const png = await sharp(imagenes.get(t.valor)).resize(tamanoEmoji, tamanoEmoji).png().toBuffer();
        capas.push({ input: png, left: Math.round(x), top: Math.round(baseline - tamanoEmoji * 0.85) });
        x += tamanoEmoji;
      } else {
        textos.push(`<text x="${Math.round(x)}" y="${baseline}" font-family="Noto Color Emoji, sans-serif" font-size="${fuente}" fill="black">${escapar(t.valor)}</text>`);
        x += tamanoEmoji;
      }
    }
  }
  const svg = Buffer.from(`<svg width="${ancho}" height="${alto}" xmlns="http://www.w3.org/2000/svg">${textos.join('')}</svg>`);
  return [{ input: svg, top: 0, left: 0 }, ...capas];
}

// Separa "arriba $m abajo". Sin separador, todo el texto va arriba.
function separarTexto(texto) {
  const i = texto.indexOf(SEPARADOR);
  if (i === -1) return { arriba: texto, abajo: null };
  return { arriba: texto.slice(0, i).trim(), abajo: texto.slice(i + SEPARADOR.length).trim() };
}

// Reparte el interior del globo entre los textos y el medio respondido (sticker, imagen o video)
function calcularDisposicion(W, H, { arriba, abajo }, conMedia, INTERIOR, { media: parte = 0.5, mediaArriba = false, sola = null } = {}) {
  const X = Math.round(W * INTERIOR.x);
  const Y = Math.round(H * INTERIOR.y);
  const IW = Math.round(W * INTERIOR.w);
  const IH = Math.round(H * INTERIOR.h);
  const dosPartes = abajo !== null;
  const bloques = [];

  if (!conMedia) {
    if (!dosPartes) return { bloques: [{ texto: arriba, x: X, y: Y, w: IW, h: IH }], media: null };
    const mitad = IH / 2;
    if (arriba) bloques.push({ texto: arriba, x: X, y: Y, w: IW, h: mitad });
    if (abajo) bloques.push({ texto: abajo, x: X, y: Y + mitad, w: IW, h: mitad });
    return { bloques, media: null };
  }

  const hayTexto = !!arriba || !!abajo;
  if (!hayTexto && sola) { const c = Globos.cajaSola(INTERIOR, sola); return { bloques, media: { x: Math.round(W * c.x), y: Math.round(H * c.y), w: Math.round(W * c.w), h: Math.round(H * c.h) } }; }
  const alturaMedia = hayTexto ? Math.round(IH * parte) : IH;
  const restante = IH - alturaMedia;
  if (dosPartes) {
    const topH = arriba ? restante / 2 : 0;
    const botH = abajo ? restante / 2 : 0;
    if (arriba) bloques.push({ texto: arriba, x: X, y: Y, w: IW, h: topH });
    if (abajo) bloques.push({ texto: abajo, x: X, y: Y + topH + alturaMedia, w: IW, h: botH });
    return { bloques, media: { x: X, y: Y + topH, w: IW, h: alturaMedia } };
  }
  if (mediaArriba) {
    if (arriba) bloques.push({ texto: arriba, x: X, y: Y + alturaMedia, w: IW, h: restante });
    return { bloques, media: { x: X, y: Y, w: IW, h: alturaMedia } };
  }
  // Sin separador: el texto va arriba y el medio abajo
  if (arriba) bloques.push({ texto: arriba, x: X, y: Y, w: IW, h: restante });
  return { bloques, media: { x: X, y: Y + restante, w: IW, h: alturaMedia } };
}

// Imagen base (plantilla + textos) del tamaño de la plantilla
async function construirBase(plantilla, W, H, bloques, estilo) {
  const capas = [];
  for (const b of bloques) capas.push(...await capasDeTexto(b.texto, b, W, H, estilo));
  return sharp(plantilla).composite(capas).png().toBuffer();
}

// Sticker, imagen o video citados (o null)
function detectarMedia(quoted) {
  if (!quoted) return null;
  const sticker = AudioSticker.obtenerStickerMessage(quoted);
  if (sticker) return { tipo: 'sticker', mensaje: sticker };
  if (quoted.imageMessage) return { tipo: 'imagen', mensaje: quoted.imageMessage };
  if (quoted.videoMessage) return { tipo: 'video', mensaje: quoted.videoMessage };
  return null;
}

// Descarga el medio citado con su clave original; si WhatsApp pide re-subirlo, Baileys lo pide por sock.updateMediaMessage
async function descargar(sock, msg, media) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const campo = { sticker: 'stickerMessage', imagen: 'imageMessage', video: 'videoMessage' }[media.tipo];
  const citado = {
    key: { remoteJid: msg.key.remoteJid, id: ctx?.stanzaId, participant: ctx?.participant, fromMe: false },
    message: { [campo]: media.mensaje },
  };
  return downloadMediaMessage(citado, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage, logger: sock.logger });
}

// Duración en segundos del audio del sticker (guardada, embebida o 1 por defecto)
function duracionAudio(sticker) {
  const hash = sticker.fileSha256 ? U.hashToHex(sticker.fileSha256) : null;
  const guardado = hash ? AudioSticker.leerAudioSticker(hash) : null;
  return guardado?.seconds || sticker.audioMessage?.seconds || 1;
}

// Superpone el medio sobre la base con ffmpeg: sticker animado/estático o video con su audio
async function superponerMedia(media, buffer, base, caja, tmp, margen) {
  const animado = media.tipo === 'video' || (media.tipo === 'sticker' && AudioSticker.esWebpAnimado(buffer));
  const esVideo = media.tipo === 'video';
  // La base se reduce a 512 una sola vez (antes ffmpeg la escalaba en cada cuadro); las coordenadas se ajustan a esa escala
  const { width: W, height: H } = await sharp(base).metadata();
  const factor = 512 / Math.max(W, H);
  const fondo = esVideo ? { r: 255, g: 255, b: 255, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 };
  const opaca = esVideo ? await sharp(base).flatten({ background: '#ffffff' }).toBuffer() : base; // un video no tiene transparencia
  const baseChica = await sharp(opaca).resize(512, 512, { fit: 'contain', background: fondo }).png().toBuffer();
  const padX = (512 - W * factor) / 2;
  const padY = (512 - H * factor) / 2;
  const cw = Math.round((caja.w - margen * 2) * factor);
  const ch = Math.round((caja.h - margen) * factor);
  const cx = Math.round((caja.x + margen) * factor + padX);
  const cy = Math.round((caja.y + margen / 2) * factor + padY);
  const superponer = `[1:v]scale=${cw}:${ch}:force_original_aspect_ratio=decrease,format=rgba[m];` +
    `[0:v][m]overlay=${cx}+(${cw}-overlay_w)/2:${cy}+(${ch}-overlay_h)/2:shortest=1`;
  const fpsSalida = animado && media.tipo === 'sticker' ? FPS_ANIMADO : 15;
  const filtro = `${superponer},fps=${fpsSalida}[v]`;
  // Con una sola imagen, fps no emite cuadros en ffmpeg: el estático va sin él
  const filtroEstatico = `${superponer}[v]`;

  const entrada = path.join(tmp, 'entrada.bin');
  const basePath = path.join(tmp, 'base.png');
  // Stickers animados: cada cuadro se repite según su duración real para respetar la velocidad original (con audio, no se acelera)
  let entradaArgs = ['-i', entrada];
  if (animado && media.tipo === 'sticker') {
    const meta = await sharp(buffer, { animated: true }).metadata();
    const { width, pageHeight, pages = 1, delay = [] } = meta;
    const cuadros = await sharp(buffer, { animated: true }).ensureAlpha().raw().toBuffer();
    const tamano = width * pageHeight * 4;
    const paso = 1000 / FPS_ANIMADO;
    const partes = [];
    let acumulado = 0;
    for (let f = 0; f < pages && acumulado < 8000; f++) {
      const repeticiones = Math.max(1, Math.round((delay[f] || 100) / paso));
      const cuadro = cuadros.subarray(f * tamano, (f + 1) * tamano);
      for (let r = 0; r < repeticiones; r++) partes.push(cuadro);
      acumulado += repeticiones * paso;
    }
    fs.writeFileSync(entrada, Buffer.concat(partes));
    entradaArgs = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${pageHeight}`, '-framerate', String(FPS_ANIMADO), '-i', entrada];
  } else {
    fs.writeFileSync(entrada, buffer);
  }
  fs.writeFileSync(basePath, baseChica);

  if (esVideo) {
    const salida = path.join(tmp, 'salida.mp4');
    await ff.runFFmpeg(['-loop', '1', '-i', basePath, ...entradaArgs, '-filter_complex', filtro,
      '-map', '[v]', '-map', '1:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-t', '15', salida], '-');
    return { salida, esVideo: true, animado: true };
  }
  const salida = path.join(tmp, 'salida.webp');
  if (animado) {
    await ff.runFFmpeg(['-loop', '1', '-i', basePath, ...entradaArgs, '-filter_complex', filtro,
      '-map', '[v]', '-c:v', 'libwebp_anim', '-loop', '0', '-an', '-t', '8', '-compression_level', '2', '-quality', '70', salida], '-');
  } else {
    await ff.runFFmpeg(['-i', basePath, ...entradaArgs, '-filter_complex', filtroEstatico,
      '-map', '[v]', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80', salida], '-');
  }
  return { salida, esVideo: false, animado };
}


// Crea un comando "!nombre <texto>" que pone el texto y el medio citado dentro del globo de la plantilla `archivo`.
// opciones.carpeta: donde está la plantilla (por defecto U.PLANTILLAS_DIR); opciones.interior: área blanca del globo
function crearComandoGlobo(nombre, archivo, opciones = {}) {
  const plantilla = path.join(opciones.carpeta || U.PLANTILLAS_DIR, archivo);
  const interior = opciones.interior || INTERIOR;
  // Con opciones.maxima el medio ocupa todo el rectángulo sin márgenes (el escalado conserva la relación de aspecto)
  const margen = opciones.maxima ? 0 : MARGEN_MEDIA;
  return {
    name: nombre,
    public: true,
    run: async ({ sock, msg, groupJid, args, reply }) => {
      const completo = args.join(' ').trim();
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const media = detectarMedia(quoted);
      if (!completo && !media) return reply({ text: `Uso: *!${nombre} <texto>* (puedes responder a un sticker, imagen o video; usa *$m* para texto arriba y abajo)` });

      let fuente = plantilla;
      if (opciones.prepararPlantilla) {
        try {
          fuente = await opciones.prepararPlantilla({ sock, msg });
        } catch (e) {
          return reply({ text: `❌ ${e.message}` });
        }
      }
      const { width: W, height: H } = await sharp(fuente).metadata();
      const texto = separarTexto(completo);
      const tmp = fs.mkdtempSync(path.join(U.TMP_DIR, `${nombre}-`));
      try {
        if (!media) {
          const { bloques } = calcularDisposicion(W, H, texto, false, interior, opciones.estilo);
          const base = await construirBase(fuente, W, H, bloques, opciones.estilo);
          return reply({ sticker: await aSticker(base) });
        }

        const buffer = await descargar(sock, msg, media);
        const { bloques, media: caja } = calcularDisposicion(W, H, texto, true, interior, opciones.estilo);
        const base = await construirBase(fuente, W, H, bloques, opciones.estilo);
        const { salida, esVideo, animado } = await superponerMedia(media, buffer, base, caja, tmp, margen);
        const resultado = fs.readFileSync(salida);
        if (esVideo) return reply({ video: resultado, mimetype: 'video/mp4' });

        const ogg = media.tipo === 'sticker' ? (await AudioSticker.oggDeStickerCitado(quoted))?.ogg : null;
        if (ogg) {
          const seconds = duracionAudio(media.mensaje);
          await AudioSticker.enviarStickerConAudio(sock, groupJid, msg, resultado, ogg, seconds, animado);
          // Respaldo por hash del webp enviado: si el audio incrustado se pierde al volver a citarlo, !scustom lo recupera
          try { AudioSticker.guardarOggPorContenido(U.sha256Hex(resultado), ogg, seconds); } catch (e) { console.error('[GLOBO-RESPALDO]', e.message); }
          return;
        }
        return reply({ sticker: resultado });
      } catch (e) {
        console.error(`[${nombre.toUpperCase()}]`, e.message);
        await reply({ text: `❌ !${nombre} falló: ${e.message}` });
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    },
  };
}

module.exports = crearComandoGlobo;
module.exports.detectarMedia = detectarMedia;
module.exports.descargar = descargar;
module.exports.capasDeTexto = capasDeTexto;
module.exports.FUENTES = FUENTES;

// Vista previa para el editor: mismo dibujo que el sticker, sin reducir. ejemplo: imagen que hace de medio respondido, o null
module.exports.vistaPrevia = async (plantilla, textoCompleto, { interior, estilo }, ejemplo) => {
  const { width: W, height: H } = await sharp(plantilla).metadata();
  const { bloques, media } = calcularDisposicion(W, H, separarTexto(textoCompleto), !!ejemplo, interior, estilo);
  const base = await construirBase(plantilla, W, H, bloques, estilo);
  if (!media) return base;
  const w = Math.max(1, Math.round(media.w)), h = Math.max(1, Math.round(media.h));
  const input = await sharp(ejemplo).resize(w, h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp(base).composite([{ input, left: Math.round(media.x), top: Math.round(media.y) }]).png().toBuffer();
};
