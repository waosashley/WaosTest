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
            <h4 class="m0 list-group-item ellipsed-text"><em class="fa fa-fw icon-book-open text-muted"></em> Test Manga</h4>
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

async function iniciarMock(t, { resultadosMW = [] } = {}) {
  // resolvedor del desafío replicado (sin arrancar chrome en los tests)
  retoYup.resolver = async (_js, _url, html) => {
    assert.ok(html.includes('synopsisText'), 'el desafío se resuelve sobre el HTML de la serie');
    return '42';
  };
  const vistas = { series: 0 };
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    url = String(url);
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
  assert.ok(filas.some(f => /^YM · \d+ caps/.test(f.description) || /lee online/.test(f.description)), 'fila de YupManga');
  assert.ok(filas.some(f => /^IM · \d+ caps/.test(f.description)), 'fila de InManga');

  const filaYm = filas.find(f => f.id.includes('mangacaps ym:'));
  await manga[1].run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args: filaYm.id.replace(/^!mangacaps /, '').split(' '), reply });
  assert.match(textos.at(-1), /La Vida diaria de Mai-chan/);
  assert.match(textos.at(-1), /¿Qué capítulo quieres descargar\?/);
  assert.match(textos.at(-1), /Responde a este mensaje/);
});
