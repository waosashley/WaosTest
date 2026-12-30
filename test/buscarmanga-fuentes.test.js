// Multi-fuente de !buscarmanga: ManhwaWeb + InManga + YupManga.
// Con ManhwaWeb vacío, el menú debe juntar resultados de InManga y YupManga,
// y un título de YupManga abre con enlace de lectura online (no hay PDF).
require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const { proto } = require('@whiskeysockets/baileys');

const M = require('../lib/manga');
const manga = require('../plugins/buscarmanga');

const GUIO_IM = '11111111-aaaa-4bcd-9dbc-ca6d00b88a32';
const CAP_IM = '22222222-bbbb-4a83-4bc4-8ae3-1afcb653b755';
const PAG_IM = ['33333333-cccc-4b7b-8937-1afc3a3ac31a', '44444444-dddd-405f-9c46-70ad101b63fe'];

// Fragmento que devuelve inmanga.com/manga/getMangasConsultResult
const HTML_IM = `
    <div class="col-xs-12 mb-lg">…</div>
    <div class="col-xs-12">
        <p class="custom-p">…</p>
    </div>
        <a href="/ver/manga/Test-Manga/${GUIO_IM}" class="manga-result col-md-4 col-sm-6 col-xs-12">
            <div class="panel widget">
                <div class="list-group col-xs-12">
                    <h4 class="m0 list-group-item ellipsed-text"><em class="fa fa-fw icon-book-open text-muted"></em> Test Manga</h4>
                </div>
                <div class="p0 col-md-4 col-xs-4 panel-body">
                    <img data-src="https://cdn1.intomanga.com/i/m/${GUIO_IM}/t/o/${GUIO_IM}.jpg" alt="Test Manga Manga Online - InManga" class="lazy">
                </div>
                <div class="list-group col-xs-8 col-md-8">
                    <span class="list-group-item"><h4 class="mb0 mt0"><span class="label label-danger pull-right">Finalizado</span></h4>
                        <em class="fa fa-fw icon-tag text-muted"></em> Estado</span>
                    <span class="list-group-item bt-i"><h4 class="mb0 mt0"><span class="label label-info pull-right">12</span></h4>
                        <em class="icon-info text-muted"></em> Capítulos</span>
                </div>
            </div>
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

async function iniciarMock(t, { resultadosMW = [] } = {}) {
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    url = String(url);
    if (url.startsWith(M.API)) {
      if (url.includes('/library')) return Response.json({ data: resultadosMW });
      if (url.includes('/see/')) return Response.json({ the_real_name: 'Obra MW', chapters: [{ chapter: 1, link: '/leer/obra-1_01' }] });
      return Response.json({ img: [] });
    }
    if (url.startsWith('https://inmanga.com')) {
      if (url.endsWith('/manga/consult')) return new Response('', { headers: { 'set-cookie': ['ASP.NET_SessionId=x; path=/'] } });
      if (url.includes('getMangasConsultResult')) {
        // confirma que llegó la sesión establecida arriba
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
    if (url.startsWith('https://www.yupmanga.com/ajax/search_series.php')) {
      return Response.json({ series: [
        { id: 'YUPSERIE1', title: 'La Vida diaria de Mai-chan', description: 'Gore clásico', cover_url: '', url: '/series.php?id=YUPSERIE1' },
      ] });
    }
    throw new Error(`URL inesperada en el mock: ${url}`);
  });
  return manga;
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
  assert.match(mai.enlace, /series\.php\?id=YUPSERIE1/);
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

test('el menú muestra la fuente de cada resultado y YupManga lleva a su enlace', async t => {
  await iniciarMock(t);
  const mensajes = [], textos = [];
  const sock = {
    user: { id: '1@s.whatsapp.net' },
    relayMessage: async (_, m) => mensajes.push(proto.Message.decode(proto.Message.encode(m).finish()).interactiveMessage),
  };
  const G = 'g@g.us';
  const reply = async m => { textos.push(m.text); return { key: { id: 'x' } }; };

  const plugin = manga[0];
  await plugin.run({ sock, groupJid: G, args: ['mai', 'chan'], reply });
  const params = JSON.parse(mensajes.at(-1).nativeFlowMessage.buttons[0].buttonParamsJson);
  const filas = params.sections.flatMap(s => s.rows);
  assert.ok(filas.some(f => /^YM · lee online/.test(f.description)), 'fila de YupManga');
  assert.ok(filas.some(f => /^IM · \d+ caps/.test(f.description)), 'fila de InManga');

  const filaYm = filas.find(f => f.id.includes('mangacaps ym:'));
  const argsYm = filaYm.id.replace(/^!mangacaps /, '').split(' ');
  await manga[1].run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args: argsYm, reply });
  assert.match(textos.at(-1), /éelo online/i);
  assert.match(textos.at(-1), /series\.php\?id=YUPSERIE1/);

  const filaIm = filas.find(f => f.id.includes('mangacaps im:'));
  const argsIm = filaIm.id.replace(/^!mangacaps /, '').split(' ');
  textos.length = 0;
  await manga[1].run({ sock, msg: {}, groupJid: G, senderJid: 'ana', args: argsIm, reply });
  assert.match(textos.at(-1), /Test Manga/);
  assert.match(textos.at(-1), /InManga/);
  assert.match(textos.at(-1), /Responde a este mensaje/);
});
