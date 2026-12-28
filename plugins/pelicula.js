// !pelicula <texto> — busca en PoseidonHD2 y entrega opciones de reproducción/descarga:
//   1) búsqueda → menú interactivo de películas
//   2) al elegir → menú de servidores (idioma + proveedor), con:
//        • enlace directo de reproducción/descarga (embed del proveedor)
//   Respuesta con "reproducir en navegador" (link) — simple, eficaz, cero bot prohibiciones.
const P = require('../lib/poseidon');
const U = require('../lib/utils');
const { sendMenu } = require('./menu');

const TTL = 10 * 60 * 1000;
const busquedas = new Map();
const fichas = new Map();    // chat:user -> { slug, url, ts }

const recortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + '…' : t);
function secciones(titulo, filas) {
  const out = [];
  for (let i = 0; i < filas.length; i += 10) out.push({ title: i === 0 ? titulo : `${titulo} (${out.length + 1})`, rows: filas.slice(i, i + 10) });
  return out;
}

async function buscarCache(q) {
  const c = busquedas.get(q);
  if (c && Date.now() - c.ts < TTL) return c.res;
  const res = await P.buscar(q);
  busquedas.set(q, { ts: Date.now(), res });
  if (busquedas.size > 40) busquedas.delete(busquedas.keys().next().value);
  return res;
}

module.exports = [
{
  name: 'pelicula',
  aliases: ['peliculas', 'peli', 'verpelicula'],
  public: true,
  run: async ({ args, reply, sock, groupJid }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: 'Uso: *!pelicula <nombre>*\nEj: `!pelicula avatar 2`' });
    try {
      await reply({ text: `🎬 Buscando *${query}*…` });
      const res = await buscarCache(query);
      if (!res.length) return reply({ text: `🤷 Sin resultados para *${query}*.` });
      const filas = res.map(m => ({
        title: recortar(m.titulo, 32),
        description: 'Película · toca para ver servidores',
        id: `!peliservidores ${m.tmdb}/${m.slug}`,
      }));
      await sendMenu({
        sock, groupJid,
        body: `🎬 Resultados de *${query}* (${res.length}). Toca una para ver los servidores disponibles.`,
        buttonTitle: '🎥 Ver servidores',
        sections: secciones('Películas', filas),
      });
    } catch (e) {
      console.error('[PELICULA]', e.message);
      return reply({ text: `❌ Falló la búsqueda: ${String(e.message || e).slice(0, 140)}` });
    }
  },
},
{
  name: 'peliservidores',
  public: true,
  run: async ({ args, reply, sock, groupJid, senderJid }) => {
    const ruta = args.join(' ').trim();   // tmdb/slug
    if (!ruta.includes('/')) return reply({ text: '⚠️ Elige una película desde *!pelicula*.' });
    try {
      const d = await P.detallePelicula(`/pelicula/${ruta}`);
      if (!d.embeds.length) return reply({ text: '⚠️ No encontré servidores activos para esta película.' });

      // Agrupar por idioma, cada opción = servidor (embed URL directa, funciona en navegador)
      const filas = d.embeds.slice(0, 24).map((e, i) => ({
        title: recortar(`${e.idioma}`, 24),
        description: recortar(`${e.proveedor}`, 60),
        id: `!pelilink ${encodeURIComponent(e.url)}`,
      }));

      await sendMenu({
        sock, groupJid,
        body:
`🎬 *${d.titulo}*${d.anio ? ` (${d.anio})` : ''}
${d.runtime ? `⏱️ ${d.runtime} min · ` : ''}${d.embeds.length} servidores

Toca un servidor para abrir el reproductor / descarga.`,
        buttonTitle: '▶️ Abrir servidor',
        sections: secciones('Servidores', filas),
      });

      // guardar contexto por si quieres responder/descargar luego
      const clave = `${groupJid}:${senderJid}`;
      fichas.set(clave, { url: `/pelicula/${ruta}`, ts: Date.now() });
      if (fichas.size > 40) fichas.delete(fichas.keys().next().value);
    } catch (e) {
      console.error('[PELISERV]', e.message);
      return reply({ text: `❌ Error: ${String(e.message || e).slice(0, 140)}` });
    }
  },
},
{
  name: 'pelilink',
  public: true,
  run: async ({ args, reply, sock, groupJid, msg }) => {
    let url = decodeURIComponent(args.join(' ').trim());
    if (!url.includes('player.poseidonhd2.co')) return reply({ text: '⚠️ Servidor inválido.' });

    const aviso = await reply({ text: '⏳ Resolviendo el vídeo… (puede tardar 30-60 s)' });
    try {
      // 1) intentar HLS real via browser
      const r = await P.resolverM3U8(url, { timeoutMs: 60000 });
      let destino = null;
      if (r && r.m3u8) {
        destino = r.m3u8;
      } else {
        // fallback: anonimizador (link al embed/servidor)
        destino = await P.resolverEmbed(url) || url;
        const prov = (destino.match(/https:\/\/([^\/]+)/) || [])[1] || 'servidor';
        return reply({ text: `🎬 *Enlace del servidor*\n🔗 ${destino}\n\n👆 Ábrelo en tu navegador para ver o descargar.` });
      }

      // 2) descargar HLS completo a mp4 (archivo temporal)
      const crypto = require('crypto');
      const salida = require('path').join(U.TMP_DIR, `peli_${crypto.randomBytes(5).toString('hex')}.mp4`);
      await reply({ text: '📥 Descargando el vídeo (esto puede tomar varios minutos)…' });
      await P.descargarHls(destino, salida, {});

      // 3) enviar como DOCUMENTO y 4) borrar
      const sz = require('fs').statSync(salida).size;
      const LIMITE_DOC = 2 * 1024 * 1024 * 1024;
      const LIMITE_VIDEO = 64 * 1024 * 1024;
      if (sz > LIMITE_DOC) { require('fs').rmSync(salida, { force: true }); return reply({ text: '❌ El archivo supera los 2 GB de WhatsApp.' }); }
      const media = sz <= 100 * 1024 * 1024 ? await fs.promises.readFile(salida) : require('fs').createReadStream(salida);
      await sock.sendMessage(groupJid, {
        document: media,
        mimetype: 'video/mp4',
        fileName: 'pelicula_' + Date.now() + '.mp4',
        caption: `🎬 ${(sz / 1024 / 1024).toFixed(1)} MB${sz <= LIMITE_VIDEO ? ' · enviado como documento' : ''}`,
      }, { quoted: msg });
      await new Promise(r => setTimeout(r, 3000));  // dar margen a Baileys a terminar de subir el stream
      require('fs').rmSync(salida, { force: true });   // liberar disco
      await reply({ text: `✅ Listo (${(sz / 1024 / 1024).toFixed(1)} MB) — archivo temporal borrado del servidor.` });

    } catch (e) {
      console.error('[PELILINK]', e.message);
      return reply({ text: `❌ Falló la descarga: ${String(e.message || e).slice(0, 140)}` });
    }
  },
},
];
