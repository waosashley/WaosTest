const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const { parseTiempo } = require('./cutaudio');

const TTL = 10 * 60 * 1000;
const LIMITE_VIDEO = 16 * 1024 * 1024;
const MAX_HISTORIAL = 20;
const ESTADO_INICIAL = {
  ss: null, to: null, velocidad: 1, volumen: 1, silenciado: false,
  giros: 0, espejoH: false, espejoV: false, gris: false, brillo: 0, contraste: 1,
};
const USO = [
  '🎬 *!videoeditor* — edición de vídeo en varios pasos',
  'Responde a un vídeo con *!videoeditor* para empezar. Luego usa:',
  '• *!videoeditor recortar <inicio> [fin]* — ej. 00:05 00:20',
  '• *!videoeditor velocidad <0.25-4>*',
  '• *!videoeditor volumen <0-3>*',
  '• *!videoeditor silenciar [on|off]*',
  '• *!videoeditor girar <90|180|270>*',
  '• *!videoeditor espejo <h|v>*',
  '• *!videoeditor gris*',
  '• *!videoeditor brillo <-1 a 1>* y *!videoeditor contraste <0 a 2>*',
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

// Convierte el estado en argumentos de ffmpeg: una sola pasada de codificación
function construirArgs(e, entrada, salida) {
  const args = [];
  if (e.ss !== null) args.push('-ss', String(e.ss));
  if (e.ss !== null && e.to !== null) args.push('-t', String(e.to - e.ss));
  else if (e.to !== null) args.push('-t', String(e.to));
  args.push('-i', entrada, '-map', '0:v:0', '-map', '0:a:0?');

  const vf = [];
  if (e.giros === 1) vf.push('transpose=1');
  else if (e.giros === 2) vf.push('transpose=1', 'transpose=1');
  else if (e.giros === 3) vf.push('transpose=2');
  if (e.espejoH) vf.push('hflip');
  if (e.espejoV) vf.push('vflip');
  if (e.gris) vf.push('hue=s=0');
  if (e.brillo !== 0 || e.contraste !== 1) vf.push(`eq=brightness=${e.brillo}:contrast=${e.contraste}`);
  if (e.velocidad !== 1) vf.push(`setpts=PTS/${e.velocidad}`);
  if (vf.length) args.push('-vf', vf.join(','));

  if (e.silenciado) {
    args.push('-an');
  } else {
    const af = [];
    if (e.volumen !== 1) af.push(`volume=${e.volumen}`);
    if (e.velocidad !== 1) af.push(...cadenaAtempo(e.velocidad));
    if (af.length) args.push('-af', af.join(','));
    args.push('-c:a', 'aac', '-b:a', '96k');
  }
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-f', 'mp4', salida);
  return args;
}

function resumen(e) {
  const lineas = [];
  if (e.ss !== null) lineas.push(`✂️ Recorte: desde ${e.ss}s${e.to !== null ? ` hasta ${e.to}s` : ''}`);
  if (e.velocidad !== 1) lineas.push(`⚡ Velocidad: ${e.velocidad}x`);
  if (e.silenciado) lineas.push('🔇 Sin audio');
  else if (e.volumen !== 1) lineas.push(`🔊 Volumen: ${e.volumen}`);
  if (e.giros) lineas.push(`🔄 Giro: ${e.giros * 90}°`);
  if (e.espejoH) lineas.push('↔️ Espejo horizontal');
  if (e.espejoV) lineas.push('↕️ Espejo vertical');
  if (e.gris) lineas.push('⚫ Blanco y negro');
  if (e.brillo !== 0) lineas.push(`💡 Brillo: ${e.brillo}`);
  if (e.contraste !== 1) lineas.push(`◐ Contraste: ${e.contraste}`);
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
    await ff.runFFmpeg(construirArgs(sesion.estado, sesion.input, salida), '-', { prioridadBaja: true });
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
  sesiones.set(clave, { input, estado: { ...ESTADO_INICIAL }, historial: [], timer: null, renderizando: false });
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
        if (f === null || f < 0.25 || f > 4) return aviso('Uso: *!videoeditor velocidad <0.25-4>*');
        mutar(e => ({ ...e, velocidad: f }));
        return aviso(`✅ Velocidad ${f}x.`);
      }

      case 'volumen': {
        const v = numero(valor[0]);
        if (v === null || v < 0 || v > 3) return aviso('Uso: *!videoeditor volumen <0-3>*');
        mutar(e => ({ ...e, volumen: v, silenciado: false }));
        return aviso(`✅ Volumen ${v}.`);
      }

      case 'silenciar': {
        const on = (valor[0] || 'on').toLowerCase() !== 'off';
        mutar(e => ({ ...e, silenciado: on }));
        return aviso(on ? '🔇 Audio quitado.' : '🔊 Audio restaurado.');
      }

      case 'girar': {
        const grados = numero(valor[0]);
        const pasos = { 90: 1, 180: 2, 270: 3 }[grados];
        if (!pasos) return aviso('Uso: *!videoeditor girar <90|180|270>*');
        mutar(e => ({ ...e, giros: (e.giros + pasos) % 4 }));
        return aviso(`✅ Giro añadido (${sesion.estado.giros * 90}° en total).`);
      }

      case 'espejo': {
        const eje = (valor[0] || '').toLowerCase();
        if (eje !== 'h' && eje !== 'v') return aviso('Uso: *!videoeditor espejo <h|v>*');
        mutar(e => (eje === 'h' ? { ...e, espejoH: !e.espejoH } : { ...e, espejoV: !e.espejoV }));
        return aviso(`✅ Espejo ${eje === 'h' ? 'horizontal' : 'vertical'} alternado.`);
      }

      case 'gris':
        mutar(e => ({ ...e, gris: !e.gris }));
        return aviso(`✅ Blanco y negro ${sesion.estado.gris ? 'activado' : 'desactivado'}.`);

      case 'brillo': {
        const b = numero(valor[0]);
        if (b === null || b < -1 || b > 1) return aviso('Uso: *!videoeditor brillo <-1 a 1>*');
        mutar(e => ({ ...e, brillo: b }));
        return aviso(`✅ Brillo ${b}.`);
      }

      case 'contraste': {
        const c = numero(valor[0]);
        if (c === null || c < 0 || c > 2) return aviso('Uso: *!videoeditor contraste <0 a 2>*');
        mutar(e => ({ ...e, contraste: c }));
        return aviso(`✅ Contraste ${c}.`);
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
