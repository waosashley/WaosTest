// !buscarmanga — busca en ManhwaWeb, InManga, YupManga y las webs de Suwayomi (todas en español):
//   1) !buscarmanga <texto>  → menú con los títulos; el mismo título de varias webs sale una vez
//   2) al elegir título      → mensaje "¿Qué capítulo quieres descargar?" (!mangacaps <id>)
//   3) el usuario RESPONDE ese mensaje citándolo con el número (5, 5.2) o un rango (5-8) → llega el PDF
//   4) bajo el PDF, un botón para el capítulo siguiente (!mangapdf <id> <número>)
// Si una web falla o no tiene el capítulo, se prueba con las otras que tienen el título.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const M = require('../lib/manga');
const U = require('../lib/utils');
const { sendMenu } = require('./menu');

const TTL_CACHE = 10 * 60 * 1000;
const TTL_INCOMPLETA = 60 * 1000;            // búsqueda en la que alguna fuente no respondió
const TTL_PENDIENTE = 6 * 60 * 60 * 1000;    // tiempo para responder al listado
const MAX_LISTAS = 40;
const POR_PAGINA = 29;                       // más la fila de «Más resultados»: 30
const MAX_RANGO = 5;                         // capítulos por petición
const MAX_WEBS = 4;                          // webs que se consultan de un mismo título
const LIMITE_DETALLE = 20 * 1000;
const MAX_DESCARGAS = 2;                     // a la vez, entre todos los chats
const MAX_COLA = 10;
const LIMITE_CAPITULO = 10 * 60 * 1000;      // YupManga va despacio a propósito
const AVISO_LENTO = 60 * 1000;               // si tarda más, se dice que sigue en ello
const PREGUNTA = '¿Qué capítulo quieres descargar?';

const busquedas = new Map();   // consulta -> { ts, res }
const detalles = new Map();    // id -> { ts, d }
const alternativas = new Map(); // id principal -> ids del mismo título en cada web
const pendientes = new Map();  // `${groupJid}:${id del listado}` -> { idManga, senderJid, ts }

const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + '…' : t);
// Una descarga puede durar más que la conexión: tras una reconexión se responde por la nueva
let socketActual = () => null;
function duradero(ctx) {
  const principal = ctx.sock === socketActual();
  const sock = () => (principal && socketActual()) || ctx.sock;
  const enviar = async contenido => {
    for (let i = 0; ; i++) {
      try { return await sock().sendMessage(ctx.groupJid, contenido, { quoted: ctx.msg }); }
      catch (e) {
        if (i >= REINTENTOS.length) throw e;
        await U.sleep(REINTENTOS[i]);
      }
    }
  };
  return { ...ctx, sockVivo: sock, reply: enviar };
}
const REINTENTOS = [3000, 10000, 20000];

const corto = e => String(e?.message || e).slice(0, 140);

function guardar(mapa, clave, valor, max = MAX_LISTAS) {
  mapa.delete(clave);
  mapa.set(clave, valor);
  if (mapa.size > max) mapa.delete(mapa.keys().next().value);
}

function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += 10) {
    out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + 10) });
  }
  return out;
}

async function buscarCache(query) {
  const clave = query.toLowerCase();
  const c = busquedas.get(clave);
  if (c && Date.now() - c.ts < (c.res.fallidas ? TTL_INCOMPLETA : TTL_CACHE)) return c.res;
  const crudos = await M.buscarTodas(query);
  const res = M.agrupar(crudos)
    .sort((a, b) => a.puntuacion - b.puntuacion || b.fuentes.length - a.fuentes.length || b.caps - a.caps);
  res.fallidas = crudos.fallidas;
  guardar(busquedas, clave, { ts: Date.now(), res });
  return res;
}

async function detalleCache(id) {
  const c = detalles.get(id);
  if (c && Date.now() - c.ts < TTL_CACHE) return c.d;
  const d = await M.conLimite(M.detalle(id), LIMITE_DETALLE, 'La web');
  if (d.caps.length) guardar(detalles, id, { ts: Date.now(), d }, 200);
  return d;
}

/** El título en cada web que lo tiene: primero la preferida entre las que están (casi) completas. */
async function detallesDe(id) {
  const ids = (alternativas.get(id) || [id]).slice(0, MAX_WEBS);
  const r = await Promise.allSettled(ids.map(detalleCache));
  const vivos = r.filter(x => x.status === 'fulfilled').map(x => x.value);
  if (!vivos.length) throw r[0].reason;
  const conCaps = vivos.filter(d => d.caps.length);
  const maximo = Math.max(0, ...conCaps.map(d => d.caps.length));
  const completa = d => d.caps.length >= maximo * 0.9;
  return [...conCaps.filter(completa), ...conCaps.filter(d => !completa(d)).sort((a, b) => b.caps.length - a.caps.length)];
}

const SELLO = { ManhwaWeb: 'MW', InManga: 'IM', YupManga: 'YM' };

function filaDescripcion(m) {
  const otras = new Set(m.fuentes.map(f => f.fuente)).size - 1;
  let d = SELLO[m.fuente] || m.fuente;
  if (otras) d += ` +${otras} web${otras > 1 ? 's' : ''}`;
  if (m.caps) d += ` · ${m.caps} caps`;
  if (m.estado) d += ` · ${m.estado}`;
  if (m.rating) d += ` · ⭐${Number(m.rating).toFixed(1)}`;
  if (m.adulto) d += ' · 🔞';
  return d;
}

// el nombre viaja en el id para las fuentes que no lo repiten en su detalle
const idMenu = m => (m.id.includes(':') ? `${m.id}:${encodeURIComponent(m.nombre)}` : m.id);

/** "5", "5.2", "5,2", "cap 5", "capítulo 5" o "5-8" → { desde, hasta }; null si no es un capítulo */
function leerCapitulo(texto) {
  const limpio = String(texto || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/,/g, '.');
  const m = limpio.match(/^(?:cap(?:itulo)?s?\.?)?\s*(\d+(?:\.\d+)?)(?:\s*(?:-|–|a|al)\s*(\d+(?:\.\d+)?))?$/);
  if (!m) return null;
  const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]);
  return { desde: Math.min(a, b), hasta: Math.max(a, b) };
}

// ══════════════ cola de descargas: pocas a la vez y una por persona ══════════════
const ocupados = new Set();
const cola = [];
let activas = 0;

function despachar() {
  while (activas < MAX_DESCARGAS && cola.length) {
    const { tarea, fin } = cola.shift();
    activas++;
    Promise.resolve().then(tarea).catch(e => console.error('[MANGAPDF]', e.message))
      .finally(() => { activas--; fin(); despachar(); });
  }
}

/** Encola la descarga y vuelve enseguida: el chat se atiende en orden y no puede esperar minutos. */
async function encolar(ctx, trabajo) {
  const { senderJid, reply } = ctx;
  const tarea = () => trabajo(duradero(ctx));
  if (ocupados.has(senderJid)) return reply({ text: '⏳ Ya tienes una descarga en curso. Espera a que termine.' });
  if (cola.length >= MAX_COLA) return reply({ text: '⏳ Hay muchas descargas en cola. Prueba en unos minutos.' });
  ocupados.add(senderJid);
  const espera = activas >= MAX_DESCARGAS;
  cola.push({ tarea, fin: () => ocupados.delete(senderJid) });
  despachar();
  await reply({ text: espera ? `🕒 En cola (puesto ${cola.length}). Te lo mando en cuanto toque.` : '📥 Descargando…' });
}

module.exports = [
// ══════════════ 1) COMANDO PRINCIPAL: menú de títulos ══════════════
{
  name: 'buscarmanga',
  aliases: ['mangabusc', 'buscarmanhwa'],
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    const [, query, num] = args.join(' ').trim().match(/^(.*?)(?:\s*\|\s*pag\s+(\d{1,3}))?$/i);
    const pagina = Math.max(1, Number(num) || 1);
    if (!query) return reply({ text: U.aPrefijo('Uso: *!buscarmanga <texto>*\nEj.: !buscarmanga solo leveling') });
    try {
      await reply({ text: `🔎 Buscando *${query}*…` });
      const res = await buscarCache(query);
      const aviso = res.fallidas ? '\n⚠️ Alguna web no respondió; puede haber más resultados en un rato.' : '';
      if (!res.length) return reply({ text: `🤷 Sin resultados para *${query}*.${aviso}` });

      const desde = (pagina - 1) * POR_PAGINA;
      const lista = res.slice(desde, desde + POR_PAGINA);
      if (!lista.length) return reply({ text: `🤷 Ya no hay más resultados para *${query}*.` });

      const filas = lista.map(m => {
        const id = idMenu(m);
        guardar(alternativas, id, m.fuentes.map(idMenu), 2000);
        return { title: recortar(m.nombre, 30), description: recortar(filaDescripcion(m), 60), id: `!mangacaps ${id}` };
      });
      const hayMas = res.length > desde + POR_PAGINA;
      const siguiente = `!buscarmanga ${query} |pag ${pagina + 1}`;
      if (hayMas) filas.push({ title: '▶️ Más resultados', description: `Página ${pagina + 1}`, id: siguiente });

      await sendMenu({
        sock, groupJid,
        body: `📖 Resultados de *${query}* (${desde + 1}-${desde + lista.length} de ${res.length}). Toca un título para sus capítulos.` +
          (hayMas ? `\n▶️ Más resultados: ${siguiente}` : '') + aviso,
        buttonTitle: '📚 Ver títulos',
        sections: secciones('Títulos', filas),
      });
    } catch (e) {
      console.error('[BUSCARMANGA]', e.message);
      return reply({ text: `❌ Falló la búsqueda: ${corto(e)}` });
    }
  },
},

// ══════════════ 2) MENÚ DE TÍTULO → pide el número de capítulo ══════════════
{
  name: 'mangacaps',
  public: true,
  run: async ({ groupJid, senderJid, args, reply }) => {
    const id = args.join(' ').trim();
    if (!id) return reply({ text: U.aPrefijo('⚠️ Usa primero *!buscarmanga <texto>* y elige un título.') });
    try {
      const [d] = await detallesDe(id);
      if (!d) return reply({ text: '⚠️ Ese título no tiene capítulos publicados.' });

      const numeros = d.caps.map(c => c.numero);
      const total = numeros.length;
      const enviado = await reply({
        text:
`📕 *${d.nombre}* (${d.fuente})

❓ *${PREGUNTA}*

📅 Capítulos disponibles: *${total}*${total > 1 ? ` (del ${numeros[total - 1]} al ${numeros[0]})` : ''}
🔢 ${total > 25 ? 'Últimos' : 'Números'}: ${numeros.slice(0, 25).join(', ')}${total > 25 ? '…' : ''}

✍️ *Responde a este mensaje* con el número (ej.: 5 o 5.2) o un rango de hasta ${MAX_RANGO} (ej.: 5-8).
🚫 Escribe \`cancelar\` para salir.`,
      });
      const mid = enviado?.key?.id;
      if (mid) guardar(pendientes, `${groupJid}:${mid}`, { idManga: id, senderJid, ts: Date.now() }, 200);
    } catch (e) {
      console.error('[MANGACAPS]', e.message);
      return reply({ text: `❌ No pude listar capítulos: ${corto(e)}` });
    }
  },
},

// ══════════════ 3) PDF: respuesta citada al listado, o !mangapdf <id> <número> (botón «siguiente») ══════════════
{
  name: 'mangapdf',
  aliases: ['mangacheck'],
  public: true,
  silencioso: true,   // sin reacciones ⏳/✅ (es una conversación)
  // Solo cuenta si se CITA el listado: un número suelto puede ser de un juego u otra charla
  checkAnswer: async (sock, groupJid, senderJid, msg, text) => {
    const m = msg.message?.ephemeralMessage?.message || msg.message;
    const citado = m?.extendedTextMessage?.contextInfo?.stanzaId;
    if (!citado) return false;
    const clave = `${groupJid}:${citado}`;
    const p = pendientes.get(clave);
    const ctx = { sock, msg, groupJid, senderJid, reply: c => sock.sendMessage(groupJid, c, { quoted: msg }) };
    if (!p || Date.now() - p.ts > TTL_PENDIENTE) {
      pendientes.delete(clave);
      // Un listado viejo, o de antes de reiniciar el bot: se reconoce por su texto
      const q = m.extendedTextMessage.contextInfo.quotedMessage;
      const textoCitado = q?.extendedTextMessage?.text || q?.conversation || '';
      if (!p && !textoCitado.includes(PREGUNTA)) return false;
      if (!leerCapitulo(text)) return false;
      await ctx.reply({ text: U.aPrefijo('⌛ Ese listado ya caducó. Vuelve a buscarlo con *!buscarmanga <texto>*.') });
      return true;
    }
    if (p.senderJid !== senderJid) {
      if (!leerCapitulo(text)) return false;
      await ctx.reply({ text: U.aPrefijo('🙋 Ese listado lo pidió otra persona. Abre el tuyo con *!buscarmanga <texto>*.') });
      return true;
    }
    if (['cancelar', 'salir'].includes((text || '').trim().toLowerCase())) {
      pendientes.delete(clave);
      await ctx.reply({ text: '🚫 Cancelado.' });
      return true;
    }
    const rango = leerCapitulo(text);
    if (!rango) {
      if (!/\d/.test(text || '')) return false;   // charla normal
      await ctx.reply({ text: '🤔 No entendí el capítulo. Escribe solo el número (5 o 5.2) o un rango (5-8).' });
      return true;
    }
    // el listado sigue valiendo: se puede volver a citar para pedir otro capítulo
    await pedir(ctx, p.idManga, rango);
    return true;
  },

  run: async ctx => {
    const { args, reply } = ctx;
    if (!args.length) return reply({ text: U.aPrefijo('⚠️ Elige un capítulo desde el menú de *!buscarmanga*.') });
    if (args.length === 1) {
      return encolar(ctx, async vivo => {
        try { await mandarPdf(vivo, args[0]); }
        catch (e) { await fallo(vivo, e); }
      });
    }
    const rango = leerCapitulo(args.slice(1).join(' '));
    if (!rango) return reply({ text: '⚠️ No entiendo ese número de capítulo.' });
    return pedir(ctx, args[0], rango);
  },
},
];
module.exports.preparar = obtener => { socketActual = obtener; };

async function fallo({ reply }, e, cap) {
  console.error('[MANGAPDF]', e.message);
  await reply({ text: `❌ Falló la descarga${cap === undefined ? '' : ` del capítulo ${cap}`}: ${corto(e)}` });
}

/** Busca los capítulos pedidos y encola su descarga. */
async function pedir(ctx, idManga, { desde, hasta }) {
  let webs;
  try { webs = await detallesDe(idManga); }
  catch (e) { return fallo(ctx, e); }
  const todos = [...new Set(webs.flatMap(d => d.caps.map(c => Number(c.numero))))].sort((a, b) => a - b);
  const pedidos = todos.filter(n => n >= desde && n <= hasta);
  if (!pedidos.length) {
    const cerca = todos.filter(n => n >= desde - 2 && n <= hasta + 2).slice(0, 8);
    const cual = desde === hasta ? `el capítulo *${desde}*` : `capítulos del *${desde}* al *${hasta}*`;
    return ctx.reply({ text: `🤔 No encuentro ${cual}.` + (cerca.length ? `\n¿Quizás ${cerca.join(', ')}?` : '') });
  }
  const lista = pedidos.slice(0, MAX_RANGO);
  if (pedidos.length > MAX_RANGO) {
    await ctx.reply({ text: `ℹ️ Son ${pedidos.length} capítulos; mando los ${MAX_RANGO} primeros (${lista.join(', ')}).` });
  }
  return encolar(ctx, async vivo => {
    let enviados = 0;
    for (const n of lista) {
      try { await mandarCapitulo(vivo, webs, n); enviados++; }
      catch (e) { await fallo(vivo, e, n); }
    }
    const ultimo = lista[lista.length - 1];
    const proximo = todos.find(n => n > ultimo);
    if (enviados && proximo !== undefined) await botonSiguiente(vivo, idManga, webs[0].nombre, proximo);
  });
}

/** Prueba el capítulo en cada web que lo tiene hasta que una lo entregue. */
async function mandarCapitulo(ctx, webs, numero) {
  let error;
  for (const d of webs) {
    const cap = d.caps.find(c => Number(c.numero) === numero);
    if (!cap) continue;
    if (error) await ctx.reply({ text: `🔁 La web anterior falló con el capítulo ${numero}. Pruebo en *${d.fuente}*…` }).catch(() => {});
    try { return await mandarPdf(ctx, cap.slug, `${d.nombre} — Cap ${numero}`); }
    catch (e) {
      if (e.alEnviar) throw e;   // el PDF estaba bien: otra web no lo arregla
      console.error('[MANGAPDF]', d.fuente, e.message);
      error = e;
    }
  }
  throw error || new Error('ninguna web lo tiene');
}

/** Baja un capítulo y manda el PDF. Lanza si no se pudo. */
async function mandarPdf({ reply }, slug, titulo) {
  const salida = path.join(U.TMP_DIR, `manga_${randomUUID()}.pdf`);
  let limpieza;
  const lento = setTimeout(() => {
    reply({ text: `⏳ Sigo con ${titulo ? `*${titulo}*` : 'el capítulo'}; esta web va lenta.` }).catch(() => {});
  }, AVISO_LENTO);
  try {
    const bajada = M.imagenesCap(slug);
    const r = await M.conLimite(bajada, LIMITE_CAPITULO, 'La descarga').catch(e => {
      bajada.then(x => x.limpieza?.(), () => {});   // si acaba tarde, que no deje temporales
      throw e;
    });
    limpieza = r.limpieza;
    if (!r.imgs.length) throw new Error('la web no entregó ninguna imagen');
    const tituloPdf = titulo || `${r.nombre || 'Manga'} — Cap ${r.cap}`;
    const info = await M.generarPdf(r.imgs, salida, tituloPdf);
    if (!info.pages) throw new Error('las imágenes ya no están disponibles');

    const faltan = info.errores + Math.max(0, (r.total || 0) - r.imgs.length);
    const pdf = await fs.promises.readFile(salida);
    clearTimeout(lento);
    await reply({
      document: pdf,
      mimetype: 'application/pdf',
      fileName: `${tituloPdf.replace(/[^\p{L}\p{N}\s—.-]/gu, '_').slice(0, 90)}.pdf`,
      caption: `📗 *${tituloPdf}*\n${info.pages} páginas${faltan ? `\n⚠️ Incompleto: faltan ${faltan} imágenes que la web no entregó` : ''}`,
    }).catch(e => { throw Object.assign(e, { alEnviar: true }); });
  } finally {
    clearTimeout(lento);
    try { limpieza?.(); } catch (_) {}
    fs.rmSync(salida, { force: true });
  }
}

async function botonSiguiente({ sockVivo, groupJid, reply }, idManga, nombre, numero) {
  try {
    await sockVivo().relayMessage(groupJid, {
      interactiveMessage: {
        body: { text: `📖 *${nombre}*\n¿Seguimos con el capítulo ${numero}?` },
        nativeFlowMessage: { buttons: [{
          name: 'quick_reply',
          buttonParamsJson: JSON.stringify({ display_text: `▶️ Capítulo ${numero}`, id: U.aPrefijo(`!mangapdf ${idManga} ${numero}`) }),
        }] },
      },
    }, {
      additionalNodes: [{ tag: 'biz', attrs: {}, content: [{
        tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
        content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
      }] }],
    });
  } catch (e) {
    console.error('[MANGA-SIGUIENTE]', e.message);
    await reply({ text: U.aPrefijo(`📖 Para seguir, escribe: !mangapdf ${idManga} ${numero}`) }).catch(() => {});
  }
}
