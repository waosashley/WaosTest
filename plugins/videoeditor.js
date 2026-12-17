const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const VE = require('../lib/videoedit');
const { gptPrompt } = require('../lib/stellarwa');
const { parseTiempo } = require('./cutaudio');

const TTL = 10 * 60 * 1000;
const LIMITE_VIDEO = 16 * 1024 * 1024;
const MAX_HISTORIAL = 20;
// ss/to: recorte global; efectos/insertos/pistas: tiempos en segundos (efectos en el vídeo original, insertos y pistas en el resultado)
const ESTADO_INICIAL = { ss: null, to: null, efectos: [], insertos: [], pistas: [] };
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
  '• *!videoeditor saturar <inicio> <fin> <nivel 1-100>*',
  '• *!videoeditor insertar <segundo> [duración] <add|replace> [transición] [seg]* — responde a un vídeo o imagen (la duración es obligatoria en imágenes)',
  '  Transiciones: fade, fadeblack, wipeleft, wiperight, slideleft, slideright, circleopen, dissolve',
  '• *!videoeditor addaudio <inicio> <fin> <segundo>* — responde a un audio; reemplaza el audio original en ese tramo',
  '• *!videoeditor mezclar <inicio> <fin> <segundo> <volumen 0-100>* — responde a un audio; lo superpone con el original',
  '• *!videoeditor ia <instrucción>* — describe la edición en lenguaje natural y la IA la aplica (ej. ia sube el volumen del minuto 1 al 2)',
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
  for (const r of s.recursos) { try { fs.unlinkSync(r.ruta); } catch (e) {} }
  sesiones.delete(clave);
}

function renovarTimer(clave) {
  const s = sesiones.get(clave);
  if (!s) return;
  clearTimeout(s.timer);
  s.timer = setTimeout(() => cerrarSesion(clave), TTL);
  s.timer.unref?.();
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
    saturar: v => `🔥 Saturación ${v}`,
  };
  for (const f of e.efectos) {
    lineas.push(`• ${nombres[f.tipo](f.valor)}${f.inicio !== null ? ` (${f.inicio}s–${f.fin ?? 'final'})` : ''}`);
  }
  for (const ins of e.insertos) {
    lineas.push(`🎞️ Inserto en ${ins.en}s (${ins.modo === 'replace' ? 'reemplaza' : 'añade'} ${ins.duracion}s)${ins.transicion ? `, transición ${ins.transicion.tipo}` : ''}`);
  }
  for (const p of e.pistas) {
    lineas.push(`🎵 Audio ${p.reemplazar ? 'reemplaza' : 'mezclado'} en ${p.en}s (${p.fin - p.ini}s, volumen ${p.volumen}%)`);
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
    await ff.runFFmpeg(VE.construirArgs(sesion.estado, sesion.origen, sesion.recursos, sesion.input, salida), '-', { prioridadBaja: true });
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
  sesiones.set(clave, { input, origen: VE.probar(input), recursos: [], estado: { ...ESTADO_INICIAL }, historial: [], timer: null, renderizando: false });
  renovarTimer(clave);
  return reply({ text: `🎬 Vídeo cargado. Tienes 10 min para editar.\n\n${USO}` });
}

const USO_INSERTAR = 'Uso: responde a un vídeo o imagen con *!videoeditor insertar <segundo> [duración] <add|replace> [transición] [seg]*';
const COMANDOS_IA = new Set(['recortar', 'velocidad', 'volumen', 'silenciar', 'girar', 'espejo', 'gris', 'brillo', 'contraste', 'saturar', 'deshacer', 'reiniciar', 'estado']);

function promptIA(estadoActual) {
  return [
    'Eres el asistente del comando !videoeditor de un bot de WhatsApp. Conviertes la petición del usuario en comandos.',
    'Responde SOLO con comandos, uno por línea, sin explicaciones ni formato. Comandos válidos:',
    'recortar <inicio> [fin]',
    'velocidad <0.25-4> [inicio] [fin]',
    'volumen <0-3> [inicio] [fin]',
    'silenciar [on|off] [inicio] [fin]',
    'girar <90|180|270> [inicio] [fin]',
    'espejo <h|v> [inicio] [fin]',
    'gris [inicio] [fin]',
    'brillo <-1 a 1> [inicio] [fin]',
    'contraste <0 a 2> [inicio] [fin]',
    'saturar <inicio> <fin> <nivel 1-100>',
    'deshacer | reiniciar | estado',
    'Los tiempos van en segundos o mm:ss. Los efectos con tiempos usan el vídeo original; sin tiempos aplican a todo el vídeo.',
    'No uses aplicar, insertar, addaudio ni mezclar. Si la petición no se puede convertir en comandos válidos, responde solo: NINGUNO.',
    '',
    'Estado actual:',
    estadoActual,
  ].join('\n');
}
const USO_ADDAUDIO = 'Uso: responde a un audio con *!videoeditor addaudio <inicio_audio> <fin_audio> <segundo_en_vídeo>*';
const USO_MEZCLAR = 'Uso: responde a un audio con *!videoeditor mezclar <inicio_audio> <fin_audio> <segundo_en_vídeo> <volumen 0-100>*';

function extensionImagen(mimetype) {
  return mimetype === 'image/png' ? '.png' : '.jpg';
}

async function descargarRecurso(media, tipo, extension) {
  const ruta = path.join(U.TMP_DIR, `videoeditor_${crypto.randomBytes(6).toString('hex')}_rec${extension}`);
  try {
    await U.downloadMediaTo(media, tipo, ruta);
  } catch (e) {
    fs.rmSync(ruta, { force: true });
    throw e;
  }
  return ruta;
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

      case 'saturar': {
        const nivel = numero(valor[valor.length - 1]);
        const r = leerRango(valor.slice(0, -1));
        if (nivel === null || nivel < 1 || nivel > 100 || !r.ok || !r.rango || r.rango.fin === null) return aviso('Uso: *!videoeditor saturar <inicio> <fin> <nivel 1-100>*');
        agregar('saturar', nivel, r.rango);
        return aviso(`✅ Saturación ${nivel}${textoRango(r.rango)}.`);
      }

      case 'insertar': {
        const q = U.getQuotedMedia(msg);
        if (q?.type !== 'video' && q?.type !== 'image') return aviso(USO_INSERTAR);
        const en = parseTiempo(valor[0]);
        let i = 1;
        let duracion = null;
        if (valor[i] !== undefined && numero(valor[i]) !== null) { duracion = numero(valor[i]); i++; }
        const modo = (valor[i] || '').toLowerCase();
        if (modo !== 'add' && modo !== 'replace') return aviso(USO_INSERTAR);
        i++;
        const transicion = valor[i] ? valor[i].toLowerCase() : null;
        if (transicion && !VE.TRANSICIONES.includes(transicion)) return aviso(USO_INSERTAR);
        const duracionTransicion = valor[i + 1] !== undefined ? numero(valor[i + 1]) : 1;
        if (transicion && (duracionTransicion === null || duracionTransicion <= 0 || duracionTransicion > 5)) return aviso(USO_INSERTAR);
        if (en === null || en < (sesion.estado.ss ?? 0) || en > (sesion.estado.to ?? sesion.origen.duracion)) {
          return aviso('⚠️ El segundo debe estar dentro del recorte del vídeo.');
        }
        if (q.type === 'image' && !(duracion > 0 && duracion <= 60)) return aviso('⚠️ Indica cuántos segundos dura la imagen (1-60).');
        if (duracion !== null && duracion <= 0) return aviso(USO_INSERTAR);

        const ruta = await descargarRecurso(q.media, q.type, q.type === 'video' ? '.mp4' : extensionImagen(q.media.mimetype)).catch(e => {
          console.error('[VIDEOEDITOR] descarga', e.message);
          return null;
        });
        if (!ruta) return aviso('❌ No pude descargar el archivo citado.');
        if (!U.esDuenaPrincipal(senderJid, senderPn) && fs.statSync(ruta).size > LIMITE_VIDEO) {
          fs.rmSync(ruta, { force: true });
          return aviso('⚠️ Ese archivo es demasiado grande (máx. 16 MB).');
        }
        let recurso;
        if (q.type === 'image') {
          recurso = { tipo: 'imagen', ruta, duracion, tieneAudio: false };
        } else {
          const info = VE.probar(ruta);
          if (!info.duracion) { fs.rmSync(ruta, { force: true }); return aviso('❌ No pude leer la duración del vídeo citado.'); }
          recurso = { tipo: 'video', ruta, duracion: Math.min(duracion ?? info.duracion, info.duracion), tieneAudio: info.tieneAudio };
        }
        sesion.recursos.push(recurso);
        const inserto = {
          recurso: sesion.recursos.length - 1,
          en,
          duracion: recurso.duracion,
          modo,
          transicion: transicion ? { tipo: transicion, duracion: duracionTransicion } : null,
        };
        mutar(e => ({ ...e, insertos: [...e.insertos, inserto] }));
        return aviso(`✅ Inserto añadido.\n${resumen(sesion.estado)}`);
      }

      case 'addaudio':
      case 'mezclar': {
        const q = U.getQuotedMedia(msg);
        const esMezclar = sub === 'mezclar';
        const uso = esMezclar ? USO_MEZCLAR : USO_ADDAUDIO;
        if (q?.type !== 'audio') return aviso(uso);
        const ini = parseTiempo(valor[0]);
        const fin = parseTiempo(valor[1]);
        const en = parseTiempo(valor[2]);
        const volumen = esMezclar ? numero(valor[3]) : 100;
        if (ini === null || fin === null || en === null || fin <= ini || volumen === null || volumen < 0 || volumen > 100) return aviso(uso);

        const ruta = await descargarRecurso(q.media, 'audio', U.audioExtFromMime(q.media.mimetype)).catch(e => {
          console.error('[VIDEOEDITOR] descarga', e.message);
          return null;
        });
        if (!ruta) return aviso('❌ No pude descargar el audio citado.');
        if (!U.esDuenaPrincipal(senderJid, senderPn) && fs.statSync(ruta).size > LIMITE_VIDEO) {
          fs.rmSync(ruta, { force: true });
          return aviso('⚠️ Ese audio es demasiado grande (máx. 16 MB).');
        }
        const info = VE.probar(ruta);
        if (!info.duracion || ini >= info.duracion) {
          fs.rmSync(ruta, { force: true });
          return aviso(`⚠️ El audio dura ${info.duracion.toFixed(1)}s; el tramo debe empezar dentro de esa duración.`);
        }
        // Si el tramo pedido es más largo que el audio, se usa hasta el final del audio
        const finReal = Math.min(fin, info.duracion);
        sesion.recursos.push({ tipo: 'audio', ruta, duracion: info.duracion, tieneAudio: true });
        const pista = { recurso: sesion.recursos.length - 1, ini, fin: finReal, en, volumen, reemplazar: !esMezclar };
        mutar(e => ({ ...e, pistas: [...e.pistas, pista] }));
        const nota = finReal < fin ? ` (el audio termina a los ${info.duracion.toFixed(1)}s; se usa hasta ahí)` : '';
        return aviso(`✅ Audio añadido${nota}.\n${resumen(sesion.estado)}`);
      }

      case 'ia': {
        const instruccion = valor.join(' ').trim().slice(0, 500);
        if (!instruccion) return aviso('Uso: *!videoeditor ia <instrucción>* (ej. ia sube el volumen del minuto 1 al 2)');
        const texto = await gptPrompt(promptIA(resumen(sesion.estado)), instruccion).catch(e => {
          console.error('[VIDEOEDITOR] ia', e.message);
          return null;
        });
        if (!texto) return aviso('❌ La IA no pudo responder. Inténtalo de nuevo.');
        const lineas = texto.split('\n').map(l => l.replace(/^[\s\-*•>`]+|[`]+$/g, '').trim()).filter(Boolean).slice(0, 10);
        if (lineas.length === 1 && lineas[0].toUpperCase() === 'NINGUNO') return aviso('🤖 No entendí esa petición como una edición.');
        const aplicadas = [];
        const rechazadas = [];
        for (const linea of lineas) {
          const tokens = linea.split(/\s+/);
          if (!COMANDOS_IA.has(tokens[0].toLowerCase())) { rechazadas.push(linea); continue; }
          const errores = [];
          await module.exports.run({ ...ctx, args: tokens, reply: r => { if (/^⚠️|^❌|^Uso/.test(r.text)) errores.push(r.text); return Promise.resolve(); } });
          if (errores.length) rechazadas.push(linea); else aplicadas.push(linea);
        }
        const partes = [`🤖 Cambios aplicados (${aplicadas.length}):`, ...aplicadas.map(l => `• ${l}`)];
        if (rechazadas.length) partes.push(`No pude aplicar: ${rechazadas.join(' | ')}`);
        partes.push('', resumen(sesion.estado), '', 'Usa *!videoeditor aplicar* para procesar el vídeo o *deshacer* para revertir.');
        return aviso(partes.join('\n'));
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
};
