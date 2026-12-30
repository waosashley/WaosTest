// !buscarmanga — busca en ManhwaWeb, InManga y YupManga (todas en español):
//   1) !buscarmanga <texto>  → menú interactivo con los títulos de las 3 fuentes
//   2) al elegir título      → mensaje "¿Qué capítulo quieres descargar?"
//   3) el usuario RESPONDE ese mensaje citándolo con el nº del capítulo → llega el PDF
// YupManga descarga igual que las demás (flujo con token/cookies como la
// extensión oficial de Mihon; el desafío anti-bot lo resuelve chrome headless).
// También funciona escribiendo !mangacaps <id> y !mangapdf <slug> directamente.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const M = require('../lib/manga');
const U = require('../lib/utils');
const { sendMenu } = require('./menu');

const TTL_CACHE = 10 * 60 * 1000;
const TTL_PENDIENTE = 15 * 60 * 1000;   // tiempo para responder con el número de capítulo
const MAX_LISTAS = 40;

// cachés
const busquedas = new Map();   // query -> resultados
const detalles = new Map();    // id -> detalle
// pendientes de respuesta: clave `${groupJid}:${senderJid}` -> { idManga, midMensaje, ts }
const pendientes = new Map();

const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + '…' : t);

function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += 10) {
    out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + 10) });
  }
  return out;
}

async function buscarCache(query) {
  const c = busquedas.get(query);
  if (c && Date.now() - c.ts < TTL_CACHE) return c.res;
  const res = await M.buscarTodas(query);
  busquedas.set(query, { ts: Date.now(), res });
  if (busquedas.size > MAX_LISTAS) busquedas.delete(busquedas.keys().next().value);
  return res;
}

async function detalleCache(id) {
  const c = detalles.get(id);
  if (c && Date.now() - c.ts < TTL_CACHE) return c.d;
  const d = await M.detalle(id);
  detalles.set(id, { ts: Date.now(), d });
  if (detalles.size > MAX_LISTAS) detalles.delete(detalles.keys().next().value);
  return d;
}

function pendienteVigente(clave, mid) {
  const p = pendientes.get(clave);
  if (!p || Date.now() - p.ts > TTL_PENDIENTE) { pendientes.delete(clave); return null; }
  // si citan otro mensaje (no el listado de este manga), no lo tomamos
  if (mid && p.midMensaje && p.midMensaje !== mid) return null;
  return p;
}

const SELLO = { ManhwaWeb: 'MW', InManga: 'IM', YupManga: 'YM' };

function filaDescripcion(m) {
  let d = `${SELLO[m.fuente] || m.fuente} · ${m.caps} caps`;
  if (m.enlace) d = `${SELLO.YupManga} · lee online`;   // aún sin capítulos listados
  if (m.estado) d += ` · ${m.estado}`;
  if (m.rating) d += ` · ⭐${Number(m.rating).toFixed(1)}`;
  if (m.adulto) d += ' · 🔞';
  return d;
}

// el nombre viaja en el id para las fuentes que no lo repiten en su detalle
function idMenu(m) {
  return m.id.includes(':') ? `${m.id}:${encodeURIComponent(m.nombre)}` : m.id;
}

// ══════════════ 1) COMANDO PRINCIPAL: menú de títulos ══════════════
module.exports = [
{
  name: 'buscarmanga',
  aliases: ['mangabusc', 'buscarmanhwa'],
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    const texto = args.join(' ').trim();
    const pagMatch = texto.match(/^(.*?)\s*\|pag\s+(\d+)$/i);
    const query = (pagMatch ? pagMatch[1] : texto).trim();
    const pagina = pagMatch ? Number(pagMatch[2]) : 0;
    if (!query) return reply({ text: 'Uso: *!buscarmanga <texto>*\nEj: `!buscarmanga solo leveling`' });
    try {
      await reply({ text: `🔎 Buscando *${query}* en ManhwaWeb, InManga y YupManga…` });
      const res = await buscarCache(query);
      if (!res.length) return reply({ text: `🤷 Sin resultados para *${query}* en ninguna fuente.` });

      const desde = pagina * 30;
      const paginaRes = res.slice(desde, desde + 30);
      if (!paginaRes.length) return reply({ text: `🤷 Ya no hay más resultados para *${query}*.` });

      const filas = paginaRes.map(m => ({
        title: recortar(m.nombre, 30),
        description: recortar(filaDescripcion(m), 60),
        id: `!mangacaps ${idMenu(m)}`,
      }));

      await sendMenu({
        sock, groupJid,
        body: `📖 Resultados de *${query}* (${paginaRes.length} de ${res.length}). Toca un título para sus capítulos.` +
          (res.length > 30 ? `\n▶️ Más resultados: \`${query} |pag ${pagina + 1}\`` : ''),
        buttonTitle: '📚 Ver capítulos',
        sections: secciones('Títulos', filas),
      });
    } catch (e) {
      console.error('[BUSCARMANGA]', e.message);
      return reply({ text: `❌ Falló la búsqueda: ${String(e.message || e).slice(0, 150)}` });
    }
  },
},

// ══════════════ 2) MENÚ DE TÍTULO → pide el número de capítulo ══════════════
{
  name: 'mangacaps',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, args, reply }) => {
    const id = args.join(' ').trim();
    if (!id) return reply({ text: '⚠️ Usa primero *!buscarmanga <texto>* y elige un título.' });
    try {
      const d = await detalleCache(id);
      if (d.enlace && !d.caps.length) {
        return reply({ text: `🌐 *${d.nombre}* está en *${d.fuente}*, cuya web no permite descargar PDF.\nLéelo online aquí:\n${d.enlace}` });
      }
      if (!d.caps.length) return reply({ text: '⚠️ Ese título no tiene capítulos publicados.' });

      const numeros = d.caps.map(c => c.numero);
      const listaNumeros = numeros.slice(0, 25).map(String).join(', ');
      const sufijo = numeros.length > 25 ? `, … (${numeros.length} en total)` : '';

      const enviado = await reply({
        text:
`📕 *${d.nombre}* (${d.fuente})

❓ *¿Qué capítulo quieres descargar?*

📅 Capítulos disponibles: *${numeros.length}*
🔢 Números: ${listaNumeros}${sufijo}

✍️ *Responde a este mensaje* escribiendo el número del capítulo (ej: \`5\` o \`5.2\`).
🚫 Escribe \`cancelar\` para salir.`,
      });

      const clave = `${groupJid}:${senderJid}`;
      pendientes.set(clave, {
        idManga: id,
        midMensaje: enviado?.key?.id || null,
        ts: Date.now(),
      });
      if (pendientes.size > MAX_LISTAS) pendientes.delete(pendientes.keys().next().value);
    } catch (e) {
      console.error('[MANGACAPS]', e.message);
      return reply({ text: `❌ No pude listar capítulos: ${String(e.message || e).slice(0, 140)}` });
    }
  },
},

// ══════════════ 3) HANDLER PASIVO: respuesta citada con el nº de capítulo ══════════════
{
  name: 'mangacheck',
  silencioso: true,   // sin reacciones ⏳/✅ (es una conversación)
  checkAnswer: async (sock, groupJid, senderJid, msg, text) => {
    const clave = `${groupJid}:${senderJid}`;

    // Solo procesamos: mensajes que CITAN nuestro listado, o bien un número suelto
    // cuando hay un pendiente reciente del mismo usuario.
    const ctxInfo = msg.message?.extendedTextMessage?.contextInfo;
    const citadoId = ctxInfo?.stanzaId || null;
    const p = pendienteVigente(clave, citadoId);
    if (!p) return false;

    const limpio = (text || '').trim().toLowerCase();
    if (!limpio) return false;

    const ctx = { sock, msg, groupJid, senderJid, reply: c => sock.sendMessage(groupJid, c, { quoted: msg }) };

    if (['cancelar', 'cancels', 'salir'].includes(limpio)) {
      pendientes.delete(clave);
      await ctx.reply({ text: '🚫 Cancelado.' });
      return true;
    }

    // acepta "5", "5.2", "cap 5", "capitulo 5.2"
    const mNum = limpio.match(/^(?:cap(?:itulo)?)?\s*(\d+(?:\.\d+)?)$/);
    if (!mNum) return false; // no es un número: dejamos pasar el texto como mensaje normal

    const d = await detalleCache(p.idManga).catch(() => null);
    if (!d) { pendientes.delete(clave); return false; }

    const objetivo = Number(mNum[1]);
    const capObj = d.caps.find(c => Number(c.numero) === objetivo);
    pendientes.delete(clave);
    if (!capObj) {
      const cerquita = d.caps.map(c => c.numero).filter(n => Math.abs(n - objetivo) <= 2).slice(0, 8);
      await ctx.reply({ text: `🤔 No encuentro el capítulo *${objetivo}*.` + (cerquita.length ? `\n¿Quizás: ${cerquita.join(', ')}?` : '') });
      return true;
    }

    // delegamos en el mismo flujo de descarga que usa !mangapdf
    await enviarPdf(ctx, capObj.slug);
    return true;
  },

  // ══════════════ 3b) !mangapdf directo (por si alguien cita/usa el comando) ══════════════
  run: async ({ args, reply, sock, groupJid, msg }) => {
    const slug = args.join(' ').trim();
    if (!slug) return reply({ text: '⚠️ Elige un capítulo desde el menú de *!buscarmanga*.' });
    return enviarPdf({ reply, sock, groupJid, msg }, slug);
  },
},
];

// ══════════════ descarga + envío del PDF ══════════════
async function enviarPdf({ reply, sock, groupJid, msg }, slug) {
  await reply({ text: '📥 Descargando capítulo…' });
  const salida = path.join(U.TMP_DIR, `manga_${randomUUID()}.pdf`);
  let limpieza = null;
  try {
    const r = await M.imagenesCap(slug);
    const { imgs, nombre, cap, extra } = r;
    limpieza = typeof r.limpieza === 'function' ? r.limpieza : null;
    if (!imgs.length) return reply({ text: '⚠️ Ese capítulo no tiene imágenes.' });

    const tituloPdf = `${nombre} — Cap ${cap}`;
    const info = await M.generarPdf(imgs, salida, tituloPdf, extra || null);

    if (!info.pages) return reply({ text: '⚠️ Las imágenes de ese capítulo ya no están disponibles en la web. Prueba con otro.' });
    const pdf = await fs.promises.readFile(salida);
    await sock.sendMessage(groupJid, {
      document: pdf,
      mimetype: 'application/pdf',
      fileName: `${tituloPdf.replace(/[^\w\s—.-]/g, '_').slice(0, 60)}.pdf`,
      caption: `📗 *${tituloPdf}*\n${info.pages} páginas${info.errores ? ` · ${info.errores} imágenes sin cargar` : ''}`,
    }, { quoted: msg });
  } catch (e) {
    console.error('[MANGAPDF]', e.message);
    return reply({ text: `❌ Falló la descarga: ${String(e.message || e).slice(0, 140)}` });
  } finally {
    if (limpieza) try { limpieza(); } catch (_) {}
    fs.rmSync(salida, { force: true });
  }
}
