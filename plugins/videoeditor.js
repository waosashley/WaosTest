const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { parseTiempo } = require('./cutaudio');

const TTL = 10 * 60 * 1000;
const LIMITE_VIDEO = 16 * 1024 * 1024;
const MAX_HISTORIAL = 20;
// ss/to: recorte global; efectos: [{ tipo, valor, inicio, fin }] con inicio/fin en segundos o null (todo el vídeo)
const ESTADO_INICIAL = { ss: null, to: null, efectos: [] };
const USO = [
  '🎬 *!videoeditor* — edición de vídeo en varios pasos',
  'Responde a un vídeo con *!videoeditor* para empezar. Luego usa:',
  '• *!videoeditor recortar <inicio> [fin]* — ej. 00:05 00:20',
  '• *!videoeditor velocidad <0.25-4> [inicio] [fin]*',
  '• *!videoeditor volumen <0-3> [inicio] [fin]*',
  '• *!videoeditor silenciar [on|off] [inicio] [fin]*',
  '• *!videoeditor girar <90|180|270> [inicio] [fin]*',
  '• *!videoeditor espejo <h|v> [inicio] [fin]*',
  '• *!videoeditor gris [inicio] [fin]*',
  '• *!videoeditor brillo <-1 a 1> [inicio] [fin]* y *!videoeditor contraste <0 a 2> [inicio] [fin]*',
  'Sin tiempos el efecto aplica a todo el vídeo. Con un solo tiempo, desde ese punto hasta el final.',
  '• *!videoeditor estado* | *deshacer* | *reiniciar* | *cancelar*',
  '• *!videoeditor aplicar* — procesa todo de una vez y envía el resultado',
  'Los cambios no se procesan hasta *aplicar*.',
].join('\n');

// clave "grupo:usuario" -> { input, estado, historial, timer, renderizando }
const sesiones = new Map();

function cerrarSesion(clave) {
  const s = sesiones.get(clave);
  if (!s) return;
  clearTimeout(s.timer);
  try { fs.unlinkSync(s.input); } catch (e) {}
  sesiones.delete(clave);
}

function renovarTimer(clave) {
  const s = sesiones.get(clave);
  if (!s) return;
  clearTimeout(s.timer);
  s.timer = setTimeout(() => cerrarSesion(clave), TTL);
  s.timer.unref?.();
}

function cadenaAtempo(factor) {
  const partes = [];
  let r = factor;
  while (r > 2) { partes.push(2); r /= 2; }
  while (r < 0.5) { partes.push(0.5); r /= 0.5; }
  partes.push(r);
  return partes.map(x => `atempo=${x.toFixed(4)}`);
}

// Lee "[inicio] [fin]" del final de un comando; un solo tiempo significa desde ese punto hasta el final
function leerRango(tokens) {
  if (!tokens.length) return { ok: true, rango: null };
  if (tokens.length > 2) return { ok: false };
  const inicio = parseTiempo(tokens[0]);
  if (inicio === null) return { ok: false };
  if (tokens.length === 1) return { ok: true, rango: { inicio, fin: null } };
  const fin = parseTiempo(tokens[1]);
  if (fin === null || fin <= inicio) return { ok: false };
  return { ok: true, rango: { inicio, fin } };
}

function textoRango(rango) {
  return rango ? ` de ${rango.inicio}s a ${rango.fin ?? 'el final'}` : '';
}

// Estado de efectos que aplican a un segmento [a, b]; b null = hasta el final
function estadoEnSegmento(efectos, a, b) {
  const e = { volumen: 1, silenciado: false, velocidad: 1, giros: 0, espejoH: false, espejoV: false, gris: false, brillo: 0, contraste: 1 };
  for (const f of efectos) {
    if (f.inicio !== null && f.inicio > a) continue;
    if (f.fin !== null && (b === null || b > f.fin)) continue;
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
    }
  }
  return e;
}

// Divide el vídeo en tramos según el recorte y los tiempos de los efectos
function segmentosDe(e) {
  const inicio = e.ss ?? 0;
  const puntos = new Set([inicio]);
  if (e.to !== null) puntos.add(e.to);
  for (const f of e.efectos) {
    if (f.inicio !== null) puntos.add(f.inicio);
    if (f.fin !== null) puntos.add(f.fin);
  }
  const orden = [...puntos].filter(p => p >= inicio && (e.to === null || p <= e.to)).sort((x, y) => x - y);
  const segmentos = [];
  for (let i = 0; i < orden.length; i++) {
    if (i + 1 < orden.length) segmentos.push({ a: orden[i], b: orden[i + 1] });
    else if (e.to === null) segmentos.push({ a: orden[i], b: null });
  }
  return segmentos;
}

// Un único filter_complex: cada tramo con sus efectos, luego concat. Una sola pasada de codificación.
// origen: { tieneAudio, ancho, alto } del vídeo original. Con giros de 90°/270° los tramos cambian de
// orientación, así que se ajustan a la caja original (con letterbox) para que concat funcione.
function construirArgs(e, entrada, salida, origen) {
  const { tieneAudio, ancho, alto } = origen;
  const segmentos = segmentosDe(e);
  const filtros = [];
  const ajustarCaja = ancho && alto && segmentos.some(({ a, b }) => estadoEnSegmento(e.efectos, a, b).giros % 2 === 1);
  const W = ancho ? ancho - (ancho % 2) : 0;
  const H = alto ? alto - (alto % 2) : 0;
  segmentos.forEach(({ a, b }, i) => {
    const ef = estadoEnSegmento(e.efectos, a, b);
    const corte = b !== null ? `:end=${b}` : '';
    const vf = [`trim=start=${a}${corte}`, 'setpts=PTS-STARTPTS'];
    if (ef.giros === 1) vf.push('transpose=1');
    else if (ef.giros === 2) vf.push('transpose=1', 'transpose=1');
    else if (ef.giros === 3) vf.push('transpose=2');
    if (ef.espejoH) vf.push('hflip');
    if (ef.espejoV) vf.push('vflip');
    if (ef.gris) vf.push('hue=s=0');
    if (ef.brillo !== 0 || ef.contraste !== 1) vf.push(`eq=brightness=${ef.brillo}:contrast=${ef.contraste}`);
    if (ef.velocidad !== 1) vf.push(`setpts=PTS/${ef.velocidad}`);
    if (ajustarCaja) vf.push(`scale=${W}:${H}:force_original_aspect_ratio=decrease`, `pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2`, 'setsar=1');
    filtros.push(`[0:v]${vf.join(',')}[v${i}]`);
    if (tieneAudio) {
      const af = [`atrim=start=${a}${corte}`, 'asetpts=PTS-STARTPTS'];
      const volumen = ef.silenciado ? 0 : ef.volumen;
      if (volumen !== 1) af.push(`volume=${volumen}`);
      if (ef.velocidad !== 1) af.push(...cadenaAtempo(ef.velocidad));
      filtros.push(`[0:a]${af.join(',')}[a${i}]`);
    }
  });
  const entradas = segmentos.map((_, i) => (tieneAudio ? `[v${i}][a${i}]` : `[v${i}]`)).join('');
  filtros.push(`${entradas}concat=n=${segmentos.length}:v=1:a=${tieneAudio ? 1 : 0}[vout]${tieneAudio ? '[aout]' : ''}`);

  const args = ['-i', entrada, '-filter_complex', filtros.join(';'), '-map', '[vout]'];
  if (tieneAudio) args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '96k');
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4', salida);
  return args;
}

function detectarStreams(entrada) {
  const r = spawnSync(ff.FFMPEG, ['-hide_banner', '-i', entrada]);
  const texto = String(r.stderr || '');
  const video = texto.match(/Stream #\d+:\d+.*Video:.*?(\d{2,5})x(\d{2,5})/);
  return {
    tieneAudio: /Stream #\d+:\d+.*Audio:/.test(texto),
    ancho: video ? Number(video[1]) : null,
    alto: video ? Number(video[2]) : null,
  };
}

function resumen(e) {
  const lineas = [];
  if (e.ss !== null) lineas.push(`✂️ Recorte: desde ${e.ss}s${e.to !== null ? ` hasta ${e.to}s` : ''}`);
  const nombres = {
    volumen: v => `🔊 Volumen ${v}`,
    silenciar: on => (on ? '🔇 Sin audio' : '🔊 Audio restaurado'),
    velocidad: v => `⚡ Velocidad ${v}x`,
    girar: pasos => `🔄 Giro ${pasos * 90}°`,
    espejoH: () => '↔️ Espejo horizontal',
    espejoV: () => '↕️ Espejo vertical',
    gris: () => '⚫ Blanco y negro',
    brillo: v => `💡 Brillo ${v}`,
    contraste: v => `◐ Contraste ${v}`,
  };
  for (const f of e.efectos) {
    lineas.push(`• ${nombres[f.tipo](f.valor)}${f.inicio !== null ? ` (${f.inicio}s–${f.fin ?? 'final'})` : ''}`);
  }
  return lineas.length ? lineas.join('\n') : 'Sin cambios todavía.';
}

function numero(valor) {
  const n = Number(String(valor ?? '').replace(/x$/i, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// Aplica un cambio guardando el estado anterior para poder deshacerlo
function cambiar(sesion, mutador) {
  sesion.historial.push({ ...sesion.estado });
  if (sesion.historial.length > MAX_HISTORIAL) sesion.historial.shift();
  sesion.estado = mutador({ ...sesion.estado });
}

async function renderizar(sesion) {
  const salida = path.join(U.TMP_DIR, `videoeditor_${crypto.randomBytes(6).toString('hex')}_out.mp4`);
  try {
    await ff.runFFmpeg(construirArgs(sesion.estado, sesion.input, salida, sesion), '-', { prioridadBaja: true });
    return fs.readFileSync(salida);
  } finally {
    try { fs.unlinkSync(salida); } catch (e) {}
  }
}

async function iniciar({ msg, groupJid, senderJid, senderPn, reply }, clave, q) {
  if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
  const input = path.join(U.TMP_DIR, `videoeditor_${crypto.randomBytes(6).toString('hex')}_in.mp4`);
  try {
    await U.downloadMediaTo(q.media, 'video', input);
  } catch (e) {
    try { fs.unlinkSync(input); } catch (_) {}
    console.error('[VIDEOEDITOR] descarga', e.message);
    return reply({ text: '❌ No pude descargar el vídeo citado.' });
  }
  const tamano = fs.statSync(input).size;
  if (!U.esDuenaPrincipal(senderJid, senderPn) && tamano > LIMITE_VIDEO) {
    try { fs.unlinkSync(input); } catch (_) {}
    return reply({ text: '⚠️ Ese vídeo es demasiado grande (máx. 16 MB).' });
  }
  sesiones.set(clave, { input, ...detectarStreams(input), estado: { ...ESTADO_INICIAL }, historial: [], timer: null, renderizando: false });
  renovarTimer(clave);
  return reply({ text: `🎬 Vídeo cargado. Tienes 10 min para editar.\n\n${USO}` });
}

module.exports = {
  name: 'videoeditor',
  aliases: ['ve'],
  public: true,
  run: async (ctx) => {
    const { msg, groupJid, senderJid, senderPn, args = [], reply } = ctx;
    const clave = `${groupJid}:${senderJid}`;
    const q = U.getQuotedMedia(msg);
    const sesion = sesiones.get(clave);

    if (!sesion) {
      if (q?.type === 'video') return iniciar(ctx, clave, q);
      return reply({ text: USO });
    }
    renovarTimer(clave);

    const sub = (args[0] || '').toLowerCase();
    const valor = args.slice(1);
    const aviso = t => reply({ text: t });
    const mutar = mutador => cambiar(sesion, mutador);
    const agregar = (tipo, efectoValor, rango) => mutar(e => ({
      ...e,
      efectos: [...e.efectos, { tipo, valor: efectoValor, inicio: rango ? rango.inicio : null, fin: rango ? rango.fin : null }],
    }));

    switch (sub) {
      case '':
      case 'estado':
        return aviso(`📋 Estado actual:\n${resumen(sesion.estado)}`);

      case 'recortar': {
        const inicio = parseTiempo(valor[0]);
        const fin = valor.length > 1 ? parseTiempo(valor[1]) : null;
        if (inicio === null || (valor.length > 1 && fin === null)) return aviso('Uso: *!videoeditor recortar <inicio> [fin]* (ej. 00:05 00:20)');
        if (fin !== null && fin <= inicio) return aviso('⚠️ El final debe ser mayor que el inicio.');
        mutar(e => ({ ...e, ss: inicio, to: fin }));
        return aviso(`✅ Recorte listo.\n${resumen(sesion.estado)}`);
      }

      case 'velocidad': {
        const f = numero(valor[0]);
        const r = leerRango(valor.slice(1));
        if (f === null || f < 0.25 || f > 4 || !r.ok) return aviso('Uso: *!videoeditor velocidad <0.25-4> [inicio] [fin]*');
        agregar('velocidad', f, r.rango);
        return aviso(`✅ Velocidad ${f}x${textoRango(r.rango)}.`);
      }

      case 'volumen': {
        const v = numero(valor[0]);
        const r = leerRango(valor.slice(1));
        if (v === null || v < 0 || v > 3 || !r.ok) return aviso('Uso: *!videoeditor volumen <0-3> [inicio] [fin]*');
        agregar('volumen', v, r.rango);
        return aviso(`✅ Volumen ${v}${textoRango(r.rango)}.`);
      }

      case 'silenciar': {
        const primero = (valor[0] || '').toLowerCase();
        const hayEstado = primero === 'on' || primero === 'off';
        const on = primero !== 'off';
        const r = leerRango(valor.slice(hayEstado ? 1 : 0));
        if (!r.ok) return aviso('Uso: *!videoeditor silenciar [on|off] [inicio] [fin]*');
        agregar('silenciar', on, r.rango);
        return aviso(`${on ? '🔇 Audio quitado' : '🔊 Audio restaurado'}${textoRango(r.rango)}.`);
      }

      case 'girar': {
        const grados = numero(valor[0]);
        const pasos = { 90: 1, 180: 2, 270: 3 }[grados];
        const r = leerRango(valor.slice(1));
        if (!pasos || !r.ok) return aviso('Uso: *!videoeditor girar <90|180|270> [inicio] [fin]*');
        agregar('girar', pasos, r.rango);
        return aviso(`✅ Giro de ${grados}°${textoRango(r.rango)} añadido.`);
      }

      case 'espejo': {
        const eje = (valor[0] || '').toLowerCase();
        const r = leerRango(valor.slice(1));
        if ((eje !== 'h' && eje !== 'v') || !r.ok) return aviso('Uso: *!videoeditor espejo <h|v> [inicio] [fin]*');
        agregar(eje === 'h' ? 'espejoH' : 'espejoV', true, r.rango);
        return aviso(`✅ Espejo ${eje === 'h' ? 'horizontal' : 'vertical'} alternado${textoRango(r.rango)}.`);
      }

      case 'gris': {
        const r = leerRango(valor);
        if (!r.ok) return aviso('Uso: *!videoeditor gris [inicio] [fin]*');
        agregar('gris', true, r.rango);
        return aviso(`✅ Blanco y negro alternado${textoRango(r.rango)}.`);
      }

      case 'brillo': {
        const b = numero(valor[0]);
        const r = leerRango(valor.slice(1));
        if (b === null || b < -1 || b > 1 || !r.ok) return aviso('Uso: *!videoeditor brillo <-1 a 1> [inicio] [fin]*');
        agregar('brillo', b, r.rango);
        return aviso(`✅ Brillo ${b}${textoRango(r.rango)}.`);
      }

      case 'contraste': {
        const c = numero(valor[0]);
        const r = leerRango(valor.slice(1));
        if (c === null || c < 0 || c > 2 || !r.ok) return aviso('Uso: *!videoeditor contraste <0 a 2> [inicio] [fin]*');
        agregar('contraste', c, r.rango);
        return aviso(`✅ Contraste ${c}${textoRango(r.rango)}.`);
      }

      case 'deshacer': {
        if (!sesion.historial.length) return aviso('No hay cambios que deshacer.');
        sesion.estado = sesion.historial.pop();
        return aviso(`↩️ Deshecho.\n${resumen(sesion.estado)}`);
      }

      case 'reiniciar':
        mutar(() => ({ ...ESTADO_INICIAL }));
        return aviso('♻️ Cambios reiniciados. El vídeo original sigue cargado.');

      case 'cancelar':
        cerrarSesion(clave);
        return aviso('🗑️ Sesión de edición cancelada.');

      case 'aplicar': {
        if (sesion.renderizando) return aviso('⏳ Ya se está procesando tu vídeo.');
        sesion.renderizando = true;
        await aviso('🎬 Aplicando cambios...');
        try {
          const video = await renderizar(sesion);
          if (!U.esDuenaPrincipal(senderJid, senderPn) && video.length > LIMITE_VIDEO) {
            sesion.renderizando = false;
            return aviso('⚠️ El resultado supera 16 MB. Recorta el vídeo o baja la calidad antes de aplicar.');
          }
          cerrarSesion(clave);
          return reply({ video, mimetype: 'video/mp4', caption: '✅ Edición lista' });
        } catch (e) {
          console.error('[VIDEOEDITOR]', e);
          sesion.renderizando = false;
          return aviso('❌ No pude aplicar la edición. ' + String(e.message || e).slice(0, 120));
        }
      }

      default:
        return aviso(USO);
    }
  },
  construirArgs,
};
