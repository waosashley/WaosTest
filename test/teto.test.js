const test = require('node:test');
const assert = require('node:assert/strict');
const { analizar, normalizar, numeroEnPalabras } = require('../lib/teto-fonetica');
const { separarEmocion, interpretar } = require('../lib/teto-emocion');
const { VOCES, ESTILOS } = require('../lib/teto');

const kana = texto => analizar(texto).map(f => f.unidades.map(u => u.kana).join(' ')).join(' / ');

test('pasa el español a las sílabas de Teto', () => {
  assert.equal(kana('hola'), 'お ら');
  assert.equal(kana('queso guitarra'), 'け そ ぎ た 巻 ら');
  assert.equal(kana('niño bien'), 'に にょ びぇ ん');
  assert.equal(kana('tres'), 'と れ す');
  assert.equal(kana('bueno, muy cerca'), 'ぶ え の / む い せ る か');
});

test('acentúa según las reglas del español', () => {
  const tonicas = t => analizar(t)[0].unidades.filter(u => u.tipo === 'tonica').map(u => u.kana).join(' ');
  assert.equal(tonicas('casa'), 'か');
  assert.equal(tonicas('canción'), 'お');
  assert.equal(tonicas('verdad'), 'だ');
  assert.equal(tonicas('teléfono'), 'れ');
});

test('lee números, abreviaturas y signos', () => {
  assert.equal(numeroEnPalabras(1999), 'mil novecientos noventa y nueve');
  assert.equal(numeroEnPalabras(21000), 'veintiún mil');
  assert.equal(numeroEnPalabras(2000001), 'dos millones uno');
  assert.match(normalizar('1.500'), /mil quinientos/);
  assert.equal(analizar('¿qué tal? ¡bien!').map(f => f.fin).join(''), '?!');
  assert.equal(kana('xd'), kana('equis de'));
});

test('ignora lo que no se puede leer', () => {
  assert.deepEqual(analizar('😂😂 ... 日本'), []);
  assert.deepEqual(analizar(''), []);
  for (const t of ['constructor', 'w', 'ñ', 'huevo pizza xilófono whisky', "l'été", 'yyy', 'a'.repeat(300)]) {
    for (const f of analizar(t)) for (const u of f.unidades) assert.ok(u.kana, t);
  }
});

test('separa la emoción escrita y no la lee', () => {
  assert.deepEqual(separarEmocion('(Triste) hola a todos'), { emocion: 'triste', texto: 'hola a todos' });
  assert.deepEqual(separarEmocion('hola a todos (alegre)'), { emocion: 'feliz', texto: 'hola a todos' });
  assert.deepEqual(separarEmocion('hola (mi amigo)'), { emocion: null, texto: 'hola (mi amigo)' });
  assert.equal(separarEmocion('estoy triste').emocion, null);
  assert.equal(separarEmocion('(feliz)').texto, '');
});

test('la IA ajusta la lectura sin poder cambiar las palabras', async () => {
  const con = r => interpretar('hola tqm como estas', async () => (typeof r === 'string' ? r : JSON.stringify(r)));
  assert.deepEqual(await con({ emocion: 'feliz', texto: '¡Hola! tqm, ¿cómo estás?', enfasis: ['hola tqm'], lectura: { tqm: 'te quiero mucho' } }),
    { emocion: 'feliz', texto: '¡Hola! te quiero mucho, ¿cómo estás?', enfasis: ['hola', 'tqm'] });
  assert.equal((await con({ emocion: 'triste', texto: 'otra cosa' })).texto, 'hola tqm como estas');
  assert.equal((await con({ emocion: 'inventada' })).emocion, 'normal');
  const { error } = console;
  console.error = () => {};
  try {
    for (const mala of ['no es json', '', 'null']) {
      assert.deepEqual(await con(mala), { emocion: 'normal', texto: 'hola tqm como estas', enfasis: [] });
    }
  } finally { console.error = error; }
});

test('cada emoción usa una voz que existe', () => {
  for (const e of Object.values(ESTILOS)) assert.ok(VOCES[e.voz]);
});
