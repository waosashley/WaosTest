const sharp = require('sharp');
const { consultar, PALABRAS_PROHIBIDAS } = require('../lib/stellarwa');
const { prepararSticker } = require('../lib/telegram-sticker');
const { enviarPack, enParalelo, aWebp, repartirStickers } = require('../lib/stickerpack');
const { seguir } = require('../lib/procesos');
const { esPrincipalReal, getPrefix, normalizeText, squashText } = require('../lib/utils');
const { sendMenu } = require('./menu');

const POR_PAGINA = 30;
const MAX_FILAS = 10;
const MAX_BUSQUEDAS = 50;
const TTL = 10 * 60 * 1000;
const CODIGO_PACK = /^[a-z0-9_]{1,64}$/i;
const URL_PACK = /^https:\/\/t\.me\/addstickers\/([a-z0-9_]{1,64})\/?$/i;
const busquedas = new Map();
const NO_PERMITIDO = '❌ No puedo mostrar ese contenido.';
const BLOQUEO_GENERAL = ['pedofilia', 'zoofilia', 'necrofilia', 'csam'].map(squashText);
const BLOQUEO_PUBLICO = [...PALABRAS_PROHIBIDAS.filter(w => w !== 'xxx'), 'ecchi', 'ahegao', 'erotic', 'onlyfans', 'lewds'].map(squashText);
const MARCAS_ADULTO = /x[^\p{L}\p{N}]*x[^\p{L}\p{N}]*x|(?:[+r][\s._-]*18|18[\s._-]*\+)/iu;

function bloqueado(esDueña, ...textos) {
  return textos.some(texto => {
    if (typeof texto !== 'string') return false;
    const normal = squashText(texto);
    return BLOQUEO_GENERAL.some(w => normal.includes(w)) ||
      (!esDueña && (MARCAS_ADULTO.test(normalizeText(texto)) || BLOQUEO_PUBLICO.some(w => normal.includes(w))));
  });
}

function packBloqueado(pack, codigo, esDueña) {
  return (!esDueña && (pack.nsfw === true || pack.isNsfw === true)) ||
    bloqueado(esDueña, pack.title, pack.name, pack.description, codigo, ...(Array.isArray(pack.tags) ? pack.tags : []));
}

function recortar(texto, max) {
  const letras = Array.from(texto);
  return letras.length > max ? `${letras.slice(0, max - 1).join('')}…` : texto;
}

const titulo = p => p.title?.trim() || p.name?.trim() || 'Pack sin nombre';

async function buscar(query) {
  const cache = busquedas.get(query);
  if (cache && Date.now() - cache.ts < TTL) return cache.packs;
  const { json } = await consultar('/telegram/search', { query, limit: 100 });
  const resultados = json?.result?.results;
  if (!Array.isArray(resultados)) throw new Error('respuesta de búsqueda inválida');
  const unicos = new Map();
  for (const p of resultados) {
    const codigo = p?.addUrl?.match(URL_PACK)?.[1];
    if (!codigo) continue;
    if (!unicos.has(codigo.toLowerCase())) unicos.set(codigo.toLowerCase(), { ...p, codigo });
  }
  const packs = Array.from(unicos.values());
  busquedas.set(query, { ts: Date.now(), packs });
  if (busquedas.size > MAX_BUSQUEDAS) busquedas.delete(busquedas.keys().next().value);
  return packs;
}

async function enviar(codigo, { reply, sock, groupJid, senderJid }, esDueña, preparar) {
  if (bloqueado(esDueña, codigo)) return reply({ text: NO_PERMITIDO });
  return seguir('tsearch', { grupo: groupJid, usuario: senderJid, detalle: 'obteniendo pack de Telegram' }, async proceso => {
    const cancelar = new AbortController();
    proceso.alCancelar(() => cancelar.abort());
    try {
      const { json } = await consultar('/telegram/detail', { url: `https://t.me/addstickers/${codigo}` });
      proceso.verificar();
      const { pack, links } = json?.result || {};
      if (!pack || !Array.isArray(links)) throw new Error('respuesta de pack inválida');
      if (packBloqueado(pack, codigo, esDueña)) return reply({ text: NO_PERMITIDO });
      const nombre = titulo(pack);
      const fuentes = links.filter(s => s?.url && (!s.status || s.status === 200));
      if (fuentes.length === 0) return reply({ text: '🔎 Ese pack no tiene stickers que pueda enviar.' });
      await reply({ text: `📦 Preparando el pack *${nombre}* (${fuentes.length} stickers)...` });

      let terminados = 0;
      const preparados = await enParalelo(fuentes, 3, async s => {
        if (proceso.cancelado) return null;
        try {
          return await preparar(s, cancelar.signal, fuentes.length);
        } catch (e) {
          if (!proceso.cancelado) console.warn('[TSEARCH] sticker omitido:', e.message);
          return null;
        } finally {
          proceso.actualizar(++terminados / fuentes.length * 50, 'preparando stickers');
        }
      });
      proceso.verificar();
      const stickers = preparados.filter(Boolean);
      if (stickers.length === 0) return reply({ text: '❌ No pude preparar ningún sticker del pack.' });

      const { packs, sueltos } = repartirStickers(stickers);
      if (sueltos.length) {
        await reply({ text: 'ℹ️ WhatsApp exige al menos 3 stickers por pack. Te los envío por separado.' });
        for (const { buffer, isAnimated, listo } of sueltos) {
          proceso.verificar();
          await reply({ sticker: listo ? buffer : await aWebp(buffer, isAnimated) });
        }
      }
      if (packs.length > 1) {
        await reply({ text: `📦 Como eran demasiados stickers, dividí el pack en ${packs.length} paquetes.` });
      }
      let empaquetados = 0;
      for (const [indice, lote] of packs.entries()) {
        proceso.verificar();
        const trayPng = await sharp(lote[0].buffer).resize(96, 96, {
          fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 },
        }).png().toBuffer();
        await enviarPack(sock, groupJid, {
          nombre: packs.length > 1 ? `${nombre} ${indice + 1}/${packs.length}` : nombre,
          publisher: 'Telegram', stickers: lote, trayPng,
          onProgreso: i => { proceso.verificar(); proceso.actualizar(50 + (empaquetados + i) / stickers.length * 50, 'empaquetando stickers'); },
        });
        empaquetados += lote.length;
      }
      if (stickers.length < fuentes.length) {
        await reply({ text: `ℹ️ No se pudieron enviar ${fuentes.length - stickers.length} sticker(s) del pack.` });
      }
    } catch (e) {
      if (proceso.cancelado) return reply({ text: '⏹ Proceso detenido.' });
      console.error('[TSEARCH] error de pack:', e.message);
      return reply({ text: '❌ No pude obtener o enviar el pack de Telegram.' });
    }
  });
}

// comando: el que se escribe en los botones; preparar(sticker, señal, total): descarga y convierte un sticker.
function crearBusqueda({ comando, preparar }) {
  return async ctx => {
    const { args, reply, sock, groupJid, senderJid, senderPn } = ctx;
    const esDueña = esPrincipalReal(senderJid, senderPn);
    const texto = args.join(' ').trim();
    if (!texto) return reply({ text: `Uso: *${getPrefix()}${comando} <texto>*` });
    if (args[0] === '|pack') {
      if (args.length === 2 && CODIGO_PACK.test(args[1])) return enviar(args[1], ctx, esDueña, preparar);
      return reply({ text: '❌ El pack de Telegram no es válido.' });
    }
    const directo = texto.match(URL_PACK);
    if (directo) return enviar(directo[1], ctx, esDueña, preparar);

    const pagina = texto.match(/^(.*?)\s*\|pag\s+(\d+)$/i);
    const query = (pagina ? pagina[1] : texto).trim();
    const numero = pagina ? Number(pagina[2]) : 1;
    if (!query) return;
    if (bloqueado(esDueña, query)) return reply({ text: NO_PERMITIDO });
    try {
      const packs = (await buscar(query)).filter(p => !packBloqueado(p, p.codigo, esDueña));
      if (packs.length === 0) return reply({ text: `🔎 No encontré packs de stickers de Telegram para *${query}*.` });
      const total = Math.ceil(packs.length / POR_PAGINA);
      if (numero < 1 || numero > total) return reply({ text: `❌ La página ${numero} no existe (hay ${total}).` });
      const rows = packs.slice((numero - 1) * POR_PAGINA, numero * POR_PAGINA).map(p => ({
        title: recortar(titulo(p), 24),
        description: recortar(`${p.stickerCount ?? '?'} stickers${['animated', 'video'].includes(p.type) ? ' animados' : ''} · Telegram`, 72),
        id: `!${comando} |pack ${p.codigo}`,
      }));
      if (numero < total) {
        rows.push({ title: '➡️ Página siguiente', description: `Página ${numero + 1} de ${total}`, id: `!${comando} ${query} |pag ${numero + 1}` });
      }
      const sections = [];
      for (let i = 0; i < rows.length; i += MAX_FILAS) {
        sections.push({ title: i === 0 ? 'Resultados' : `Resultados (${sections.length + 1})`, rows: rows.slice(i, i + MAX_FILAS) });
      }
      await sendMenu({
        sock, groupJid, sections, buttonTitle: '📦 Elegir pack',
        body: `🔎 Packs de stickers de Telegram para *${query}*\n\nPágina ${numero} de ${total} · toca uno para enviar sus stickers.`,
      });
    } catch (e) {
      console.error('[TSEARCH] error de búsqueda:', e.message);
      return reply({ text: '❌ No pude buscar stickers de Telegram.' });
    }
  };
}

module.exports = {
  name: 'tsearch',
  public: true,
  segundoPlano: true,
  run: crearBusqueda({ comando: 'tsearch', preparar: (s, signal) => prepararSticker(s, signal) }),
  crearBusqueda, buscar, bloqueado, packBloqueado,
};
