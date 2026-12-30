// Multi-fuente de !buscarmanga: ManhwaWeb + InManga + YupManga.
// Con ManhwaWeb vacío, el menú debe juntar resultados de InManga y YupManga,
// y un título de YupManga lista capítulos y baja PDF igual que las demás
// (el resolvedor del desafío se sustituye por una réplica en el test).
require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { proto } = require('@whiskeysockets/baileys');

const M = require('../lib/manga');
const manga = require('../plugins/buscarmanga');
const retoYup = require('../lib/yup-challenge');

const GUIO_IM = '11111111-aaaa-4bcd-9dbc-ca6d00b88a32';
const CAP_IM = '22222222-bbbb-4a83-4bc4-8ae3-1afcb653b755';
const PAG_IM = ['33333333-cccc-4b7b-8937-1afc3a3ac31a', '44444444-dddd-405f-9c46-70ad101b63fe'];
const SID_YM = 'YUPSERIE1';
const CLAVE_YM = '3.00';

// Fragmento que devuelve inmanga.com/manga/getMangasConsultResult
const HTML_IM = `
        <a href="/ver/manga/Test-Manga/${GUIO_IM}" class="manga-result col-md-4 col-sm-6 col-xs-12">
            <h4 class="m0 list-group-item ellipsed-text"><em class="fa fa-fw icon-book-open text-muted"></em> Test Mai Chan</h4>
            <img data-src="https://cdn1.intomanga.com/i/m/${GUIO_IM}/t/o/${GUIO_IM}.jpg" class="lazy">
            <span class="list-group-item"><h4 class="mb0 mt0"><span class="label label-danger pull-right">Finalizado</span></h4></span>
            <span class="list-group-item bt-i"><h4 class="mb0 mt0"><span class="label label-info pull-right">12</span></h4></span>
        </a>`;

// Fragmento de inmanga.com/chapter/chapterIndexControls con las páginas
const HTML_CAP_IM = `
<input type="hidden" value="${CAP_IM}" id="ChapterIdentification" />
<input type="hidden" value="03" id="ChapterNumber" />
<input type="hidden" value="${GUIO_IM}" id="MangaIdentification" />
<input type="hidden" value="Test Manga" id="MangaName" />
<select class="form-control" id="PageList">
    <option selected="selected" value="${PAG_IM[0]}">1</option>
    <option value="${PAG_IM[1]}">2</option>
</select>`;

const HTML_SERIE_YM = `<h1>La Vida diaria de Mai-chan</h1><p id="synopsisText">Gore clásico</p>`;
const HTML_LECTOR_YM = `<script>var cfg = { chapterId: 'CAPYM1', totalPages: 5 };</script>`;

async function iniciarMock(t, { resultadosMW = [], suwayomi = null } = {}) {
  // resolvedor del desafío replicado (sin arrancar chrome en los tests)
  retoYup.resolver = async (_js, _url, html) => {
    assert.ok(html.includes('synopsisText'), 'el desafío se resuelve sobre el HTML de la serie');
    return '42';
  };
  const vistas = { series: 0 };
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    url = String(url);
    if (url.startsWith('http://127.0.0.1:4567')) {
      if (!suwayomi) throw new Error('Suwayomi apagado');
      return suwayomi(url, opts);
    }
    if (url.startsWith(M.API)) {
      if (url.includes('/library')) return Response.json({ data: resultadosMW });
      if (url.includes('/see/')) return Response.json({ the_real_name: 'Obra MW', chapters: [{ chapter: 1, link: '/leer/obra-1_01' }] });
      return Response.json({ img: [] });
    }
    if (url.startsWith('https://inmanga.com')) {
      if (url.endsWith('/manga/consult')) return new Response('', { headers: { 'set-cookie': ['ASP.NET_SessionId=x; path=/'] } });
      if (url.includes('getMangasConsultResult')) {
        assert.match(String(opts.headers.cookie || ''), /ASP.NET_SessionId=x/);
        return new Response(HTML_IM);
      }
      if (url.includes('chapter/getall')) return Response.json({
        data: JSON.stringify({ success: true, result: [
          { Identification: CAP_IM.toUpperCase(), Number: 3, FriendlyChapterNumber: '03' },
          { Identification: '99999999-eeee-4c9a-a001-afc000000001', Number: 2, FriendlyChapterNumber: '02' },
        ] }),
      });
      if (url.includes('chapterIndexControls')) return new Response(HTML_CAP_IM);
    }
    if (url.startsWith('https://www.yupmanga.com')) {
      if (/yupmanga\.com\/?$/.test(url)) {
        return new Response('ok', { headers: { 'set-cookie': ['via_mock=1; path=/'] } });
      }
      if (url.includes('search_series.php')) {
        return Response.json({ series: [
          { id: SID_YM, title: 'La Vida diaria de Mai-chan', description: 'Gore clásico', cover_url: '', url: `/series.php?id=${SID_YM}` },
        ] });
      }
      if (url.includes('series.php')) {
        vistas.series++;
        return new Response(HTML_SERIE_YM);
      }
      if (url.includes('load_chapters.php')) return Response.json({
        html: `<a href="#" data-chapter="AbCd12-_ef" data-chapter-key="${CLAVE_YM}" data-page="1" data-reader="reader_v2.php" data-pages="5">c</a>`,
        pagination: '',
      });
      if (url.includes('get_challenge.php')) {
        assert.match(String(opts.headers.cookie || ''), /via_mock=1/, 'la sesión debe viajar en la cookie');
        return Response.json({ success: true, challenge_id: 'cid123', challenge_js: 'return 1+1;' });
      }
      if (url.includes('open_chapter.php')) return Response.json({ success: true, token: 'tok123', chapter_id: 'CAPYM1' });
      if (url.includes('reader_v2.php')) return new Response(HTML_LECTOR_YM);
      if (url.includes('image-proxy-v2.php')) {
        assert.match(new URL(url).search, /context=reader/);
        assert.match(String(opts.headers.cookie || ''), /via_mock=1/);
        return new Response(new Uint8Array(2048));   // suficiente para pasar el chequeo de tamaño
      }
    }
    throw new Error(`URL inesperada en el mock: ${url}`);
  });
  return { vistas };
}

test('sin nada en ManhwaWeb, junta resultados de InManga y YupManga', async t => {
  await iniciarMock(t);
  const res = await M.buscarTodas('mai chan');
  const fuentes = res.map(m => m.fuente);
  assert.ok(fuentes.includes('InManga'));
  assert.ok(fuentes.includes('YupManga'));
  const mai = res.find(m => m.nombre.toLowerCase().includes('mai-chan'));
  assert.ok(mai, 'encuentra La Vida diaria de Mai-chan');
  assert.equal(mai.fuente, 'YupManga');
});

test('los capítulos y las imágenes de un manga de InManga se bajan igual', async t => {
  await iniciarMock(t);
  const caps = await M.detalle(`im:${GUIO_IM}:Test%20Manga`);
  assert.equal(caps.nombre, 'Test Manga');
  assert.equal(caps.fuente, 'InManga');
  assert.deepEqual(caps.caps.map(c => c.numero), [3, 2]);
  const imgs = await M.imagenesCap(caps.caps[0].slug);
  assert.equal(imgs.nombre, 'Test Manga');
  assert.equal(imgs.imgs.length, 2);
  assert.match(imgs.imgs[0], new RegExp(`cdn1\\.intomanga\\.com/i/m/${GUIO_IM}/c/${CAP_IM}/o/${PAG_IM[0]}\\.jpg`));
});

test('YupManga descarga: capítulos, token con desafío y páginas por el proxy', async t => {
  await iniciarMock(t);
  const d = await M.detalle(`ym:${SID_YM}`);
  assert.equal(d.fuente, 'YupManga');
  assert.equal(d.nombre, 'La Vida diaria de Mai-chan');
  assert.deepEqual(d.caps.map(c => c.numero), [3]);

  const imgs = await M.imagenesCap(d.caps[0].slug);
  assert.equal(imgs.nombre, 'La Vida diaria de Mai-chan');
  assert.equal(imgs.cap, '3');
  assert.equal(imgs.imgs.length, 5);        // bajadas a archivos temporales
  assert.match(imgs.imgs[0], /yup_YUPSERIE1_3-.+\.img$/);
  assert.equal(imgs.falladas, 0);
});

test('el menú muestra la fuente y los títulos de YupManga llegan hasta el PDF', async t => {
  await iniciarMock(t);
  const mensajes = [], textos = [];
  const sock = {
    user: { id: '1@s.whatsapp.net' },
    relayMessage: async (_, m) => mensajes.push(proto.Message.decode(proto.Message.encode(m).finish()).interactiveMessage),
  };
  const G = 'g@g.us';
  const reply = async m => { textos.push(m.text); return { key: { id: 'x' } }; };

  await manga[0].run({ sock, groupJid: G, args: ['mai', 'chan'], reply });
  const params = JSON.parse(mensajes.at(-1).nativeFlowMessage.buttons[0].buttonParamsJson);
  const filas = params.sections.flatMap(s => s.rows);
  assert.ok(filas.some(f => /^YM/.test(f.description) && !/0 caps/.test(f.description)), 'fila de YupManga');
  assert.ok(filas.some(f => /^IM · \d+ caps/.test(f.description)), 'fila de InManga');

  const filaYm = filas.find(f => f.id.includes('mangacaps ym:'));
  await manga[1].run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args: filaYm.id.replace(/^!mangacaps /, '').split(' '), reply });
  assert.match(textos.at(-1), /La Vida diaria de Mai-chan/);
  assert.match(textos.at(-1), /¿Qué capítulo quieres descargar\?/);
  assert.match(textos.at(-1), /Responde a este mensaje/);
});

// ─── Suwayomi, respuestas y cola ───
const pausa = ms => new Promise(r => setTimeout(r, ms));
async function hasta(cond) { for (let i = 0; i < 400 && !cond(); i++) await pausa(20); assert.ok(cond(), 'no ocurrió a tiempo'); }

// Dos webs con el mismo título; la primera no entrega páginas
function suwayomiFalso(imagen) {
  const caps = base => [[1, 1], [2, 2], [3, 2], [4, 5.2], [5, 6], [6, 7]].map(([i, n]) => ({ id: base + i, chapterNumber: n, name: `Capítulo ${n}` }));
  return (url, opts) => {
    if (url.includes('/pagina/')) return url.endsWith('/rota') ? new Response('no', { status: 500 }) : new Response(imagen);
    const { query, variables: v } = JSON.parse(opts.body);
    const datos = data => Response.json({ data });
    if (query.includes('sources(')) return datos({ sources: { nodes: [
      { id: '2', displayName: 'Web Dos (ES)', lang: 'es', isNsfw: true, extension: { pkgName: 'x.es.mangasin' } },
      { id: '1', displayName: 'Web Uno (ES)', lang: 'es', isNsfw: true, extension: { pkgName: 'x.es.lectormangalat' } },
    ] } });
    if (query.includes('fetchSourceManga')) return datos({ fetchSourceManga: { mangas: [
      { id: Number(v.source), title: 'Test Obra: Única' }, { id: 90 + Number(v.source), title: 'Nada que ver' },
    ] } });
    if (query.includes('fetchMangaAndChapters')) {
      if (!Number.isInteger(v.id)) return Response.json({ errors: [{ message: 'id nulo' }] });
      return datos({ fetchMangaAndChapters: { manga: { title: 'Test Obra: Única', source: { displayName: v.id === 1 ? 'Web Uno (ES)' : 'Web Dos (ES)' }, chapters: { nodes: caps(v.id * 100) } } } });
    }
    if (query.includes('fetchChapterPages')) return v.chapterId < 200
      ? Response.json({ errors: [{ message: 'bloqueado' }] })
      : datos({ fetchChapterPages: { pages: ['/pagina/1', '/pagina/rota'] } });
    return datos({ chapter: { name: 'c', chapterNumber: 2, manga: { title: 'Test Obra: Única', source: { displayName: 'x' } } } });
  };
}

test('Suwayomi de principio a fin: agrupa, lista, exige citar, cambia de web y avisa de lo que falta', async t => {
  t.mock.method(console, 'error', () => {});
  const imagen = await require('sharp')({ create: { width: 700, height: 1000, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).jpeg().toBuffer();
  await iniciarMock(t, { suwayomi: suwayomiFalso(imagen) });
  t.mock.method(M, 'generarPdf', async (imgs, salida) => { require('fs').writeFileSync(salida, 'pdf'); return { pages: imgs.length, errores: 0 }; });
  const menus = [], enviados = [], G = 'g2@g.us';
  const sock = {
    user: { id: '1@s.whatsapp.net' },
    relayMessage: async (_, m) => { menus.push(m.interactiveMessage); },
    sendMessage: async (_, m) => { enviados.push(m); return { key: { id: `m${enviados.length}` } }; },
  };
  const reply = m => sock.sendMessage(G, m);
  const plugin = n => manga.find(p => p.name === n || p.aliases?.includes(n));

  await plugin('buscarmanga').run({ sock, groupJid: G, args: ['test', 'obra'], reply });
  const filas = JSON.parse(menus[0].nativeFlowMessage.buttons[0].buttonParamsJson).sections.flatMap(s => s.rows);
  assert.deepEqual(filas.map(f => f.title), ['Test Obra: Única'], 'una fila por título y sin resultados ajenos');
  assert.match(filas[0].description, /^Web Uno \+1 web$/);

  await plugin('mangacaps').run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args: filas[0].id.split(' ').slice(1), reply });
  assert.match(enviados.at(-1).text, /Test Obra: Única\* \(Web Uno\)/);
  assert.match(enviados.at(-1).text, /disponibles: \*5\* \(del 1 al 7\)/);   // el 2 repetido cuenta una vez
  const mid = `m${enviados.length}`;
  const responder = (text, { cita = mid, quien = 'ana' } = {}) => plugin('mangapdf').checkAnswer(sock, G, quien, { message: { extendedTextMessage: { text, contextInfo: cita ? { stanzaId: cita } : {} } } }, text);

  assert.equal(await responder('2', { cita: null }), false, 'un número suelto no descarga nada');
  assert.equal(await responder('jaja', { quien: 'beto' }), false);
  assert.equal(await responder('2', { quien: 'beto' }), true);
  assert.match(enviados.at(-1).text, /otra persona/);
  assert.equal(await responder('el 5 y el 6'), true);
  assert.match(enviados.at(-1).text, /No entendí/);
  assert.equal(await responder('jaja qué bueno'), false);
  assert.equal(await responder('4'), true);
  assert.match(enviados.at(-1).text, /No encuentro[\s\S]*Quizás 2, 5\.2, 6/);

  // tras el fallo el listado sigue valiendo; coma decimal y tilde
  assert.equal(await responder('Capítulo 5,2'), true);
  await hasta(() => menus.length === 2);
  const pdf = enviados.findLast(m => m.document);
  assert.match(pdf.caption, /Cap 5\.2/);
  assert.ok(enviados.some(m => /Pruebo en \*Web Dos/.test(m.text || '')), 'avisa del cambio de web');
  assert.match(pdf.caption, /faltan 1 imágenes/);
  assert.match(pdf.fileName, /Única/);

  const boton = JSON.parse(menus[1].nativeFlowMessage.buttons[0].buttonParamsJson).id;
  const [comando, ...args] = boton.slice(1).split(' ');
  assert.equal(args.at(-1), '6');
  await pausa(20);
  await plugin(comando).run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args, reply });
  await hasta(() => enviados.filter(m => m.document).length === 2);
  await hasta(() => menus.length === 3);
  await pausa(20);

  // un rango manda sus capítulos en orden, y mientras tanto no se admite otra petición
  await responder('1-5.2');
  await responder('7');
  assert.ok(enviados.some(m => /Ya tienes una descarga/.test(m.text || '')));
  await hasta(() => menus.length === 4);
  assert.deepEqual(enviados.filter(m => m.document).slice(2).map(m => m.caption.match(/Cap ([\d.]+)/)[1]), ['1', '2', '5.2']);
  assert.deepEqual(require('fs').readdirSync(require('../lib/utils').TMP_DIR).filter(f => /^(sw_|manga_)/.test(f)), [], 'sin temporales olvidados');
});

test('la paginación sugiere un comando que funciona y no aparece en la última página', async t => {
  t.mock.method(console, 'error', () => {});
  await iniciarMock(t, { resultadosMW: Array.from({ length: 35 }, (_, i) => ({ real_id: `serie-${i}`, the_real_name: `Serie larga ${i}`, _numero_cap: 3 })) });
  const menus = [];
  const sock = { relayMessage: async (_, m) => { menus.push(m.interactiveMessage); } };
  const correr = args => manga[0].run({ sock, groupJid: 'g', args, reply: async () => ({}) });
  await correr(['serie', 'larga']);
  const filas = JSON.parse(menus[0].nativeFlowMessage.buttons[0].buttonParamsJson).sections.flatMap(s => s.rows);
  assert.equal(filas.length, 30);
  assert.equal(filas.at(-1).id, '!buscarmanga serie larga |pag 2');
  await correr(filas.at(-1).id.split(' ').slice(1));
  assert.match(menus[1].body.text, /30-35 de 35/);
  assert.doesNotMatch(menus[1].body.text, /Más resultados/);
});

test('un listado de antes de reiniciar avisa de que caducó', async () => {
  const enviados = [];
  const sock = { sendMessage: async (_, m) => { enviados.push(m.text); return {}; } };
  const responder = (text, citado) => manga.find(p => p.name === 'mangapdf').checkAnswer(sock, 'g', 'ana',
    { message: { extendedTextMessage: { text, contextInfo: { stanzaId: 'viejo', quotedMessage: { conversation: citado } } } } }, text);
  assert.equal(await responder('5', 'hola'), false);
  assert.equal(await responder('gracias', '❓ *¿Qué capítulo quieres descargar?*'), false);
  assert.equal(await responder('5', '❓ *¿Qué capítulo quieres descargar?*'), true);
  assert.match(enviados[0], /caducó/);
});

test('si WhatsApp se reconecta a mitad de la descarga, el error llega por la conexión nueva', async t => {
  t.mock.method(console, 'error', () => {});
  let soltar;
  t.mock.method(M, 'imagenesCap', () => new Promise((_, no) => { soltar = () => no(new Error('web caída')); }));
  const nuevos = [];
  const viejo = { sendMessage: async () => ({}) };
  const nuevo = { sendMessage: async (_, m) => { nuevos.push(m.text); return {}; } };
  let actual = viejo;
  manga.preparar(() => actual);
  t.after(() => manga.preparar(() => null));
  await manga.find(p => p.name === 'mangapdf').run({ sock: viejo, msg: {}, groupJid: 'g', senderJid: 'eva', args: ['sw_c1'], reply: async () => ({}) });
  await hasta(() => soltar);
  viejo.sendMessage = async () => { throw new Error('Connection Closed'); };
  actual = nuevo;
  soltar();
  await hasta(() => nuevos.length);
  assert.match(nuevos[0], /❌ Falló la descarga: web caída/);
});
