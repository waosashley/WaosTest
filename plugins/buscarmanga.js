// !buscarmanga — busca en ManhwaWeb:
//   1) !buscarmanga <texto>  → carrusel con las portadas (si no se puede enviar, menú de lista)
//   2) al elegir título      → mensaje "¿Qué capítulo quieres descargar?" con los disponibles
//   3) el usuario RESPONDE ese mensaje citándolo con el número del capítulo → llega el PDF
// También funciona escribiendo !mangacaps <id> y !mangapdf <slug> directamente.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const M = require('../lib/manga');
const U = require('../lib/utils');
const { sendMenu } = require('./menu');
const { enviarCarrusel, POR_PAGINA } = require('../lib/manga-carrusel');

const TTL_CACHE = 10 * 60 * 1000;
const TTL_PENDIENTE = 15 * 60 * 1000;   // tiempo para responder con el número de capítulo
const MAX_LISTAS = 40;
const POR_BUSQUEDA = 30; // resultados que da la web en cada página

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

async function buscarCache(query, page = 0) {
  const clave = `${page}:${query}`;
  const c = busquedas.get(clave);
  if (c && Date.now() - c.ts < TTL_CACHE) return c.res;
  const res = await M.buscar(query, page);
  busquedas.set(clave, { ts: Date.now(), res });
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

// ══════════════ 1) COMANDO PRINCIPAL: menú de títulos ══════════════
module.exports = [
{
  name: 'buscarmanga',
  aliases: ['mangabusc', 'buscarmanhwa'],
  public: true,
  run: async ({ args, reply, sock, groupJid, subbot }) => {
    const texto = args.join(' ').trim();
    const pagMatch = texto.match(/^(.*?)\s*\|\s*pag\s+(\d{1,3})$/i);
    const query = (pagMatch ? pagMatch[1] : texto).trim();
    const pagina = pagMatch ? Math.max(1, Number(pagMatch[2])) : 1;
    if (!query) return reply({ text: 'Uso: *!buscarmanga <texto>*\nEj: `!buscarmanga solo leveling`' });
    try {
      await reply({ text: `🔎 Buscando *${query}* en ManhwaWeb…` });
      const desde = (pagina - 1) * POR_PAGINA;
      const inicio = desde % POR_BUSQUEDA;
      const res = await buscarCache(query, Math.floor(desde / POR_BUSQUEDA));
      const lista = res.slice(inicio, inicio + POR_PAGINA);
      if (!lista.length) return reply({ text: pagina > 1 ? '🤷 No hay más resultados.' : `🤷 Sin resultados para *${query}*.` });
      const hayMas = res.length > inicio + POR_PAGINA || res.length === POR_BUSQUEDA;

      // El subbot sigue con la lista
      if (!subbot) {
        try { return await enviarCarrusel(sock, groupJid, { query, pagina, lista, mas: hayMas && `!buscarmanga ${query} |pag ${pagina + 1}` }); }
        catch (e) { console.error('[BUSCARMANGA] carrusel:', e.message); }
      }

      const filas = res.slice(0, 30).map(m => ({
        title: recortar(m.nombre, 30),
        description: recortar(`${m.tipo} · ${m.caps} caps${m.rating ? ` · ⭐${Number(m.rating).toFixed(1)}` : ''}`, 60),
        id: `!mangacaps ${m.id}`,
      }));

      await sendMenu({
        sock, groupJid,
        body: `📖 Resultados de *${query}* (${res.length}). Toca un título para ver sus capítulos.`,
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
      if (!d.caps.length) return reply({ text: '⚠️ Ese título no tiene capítulos publicados.' });

      const numeros = d.caps.map(c => c.numero);
      const listaNumeros = numeros.slice(0, 25).map(String).join(', ');
      const sufijo = numeros.length > 25 ? `, … (${numeros.length} en total)` : '';

      const enviado = await reply({
        text:
`📕 *${d.nombre}*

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
  try {
    const { imgs, nombre, cap } = await M.imagenesCap(slug);
    if (!imgs.length) return reply({ text: '⚠️ Ese capítulo no tiene imágenes.' });

    const tituloPdf = `${nombre} — Cap ${cap}`;
    const info = await M.generarPdf(imgs.slice(0, M.MAX_IMAGENES_POR_PDF), salida, tituloPdf);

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
    fs.rmSync(salida, { force: true });
  }
}
