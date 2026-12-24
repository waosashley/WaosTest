// Convierte texto en español a las sílabas japonesas que tiene grabadas Kasane Teto.

const ROMANO = { a: 0, i: 1, u: 2, e: 3, o: 4 };
const KANA = {
  '': 'あ い う え お', p: 'ぱ ぴ ぷ ぺ ぽ', b: 'ば び ぶ べ ぼ', t: 'た てぃ とぅ て と', d: 'だ でぃ どぅ で ど',
  k: 'か き く け こ', g: 'が ぎ ぐ げ ご', f: 'ふぁ ふぃ ふ ふぇ ふぉ', s: 'さ すぃ す せ そ', x: 'は ひ ふ へ ほ',
  m: 'ま み む め も', n: 'な に ぬ ね の', N: 'にゃ に にゅ にぇ にょ', C: 'ちゃ ち ちゅ ちぇ ちょ',
  S: 'しゃ し しゅ しぇ しょ', Y: 'や い ゆ いぇ よ', l: 'ら り る れ ろ', r: 'ら り る れ ろ', w: 'わ うぃ う うぇ うぉ',
};
for (const c in KANA) KANA[c] = KANA[c].split(' ');
// Consonante + i + vocal en una sola sílaba (bien → びぇ).
const YOON = { k: 'き', g: 'ぎ', n: 'に', x: 'ひ', b: 'び', p: 'ぴ', m: 'み', l: 'り', r: 'り' };
const YOON_FIN = { a: 'ゃ', u: 'ゅ', e: 'ぇ', o: 'ょ' };
// Consonante sin vocal detrás: se graba con la vocal más corta y se recorta.
const SUELTA = { p: 'ぷ', b: 'ぶ', t: 'と', d: 'ど', k: 'く', g: 'ぐ', f: 'ふ', s: 'す', x: 'ふ', m: 'む', n: 'ん', N: 'ん', C: 'ち', S: 'し', Y: 'い', l: 'る', r: 'る', R: 'る', w: 'う' };
const VOCAL_SUELTA = { t: 'o', d: 'o', C: 'i', S: 'i', Y: 'i', n: 'n', N: 'n' };

const ABREVIATURAS = {
  q: 'que', k: 'que', x: 'por', xq: 'porque', pq: 'porque', tmb: 'también', tb: 'también', bn: 'bien', dnd: 'donde',
  xd: 'equis de', msj: 'mensaje', grax: 'gracias', sr: 'señor', sra: 'señora', dr: 'doctor', dra: 'doctora',
};
const LETRAS = {
  b: 'be', c: 'ce', d: 'de', f: 'efe', g: 'ge', h: 'hache', j: 'jota', k: 'ka', l: 'ele', m: 'eme', n: 'ene', ñ: 'eñe',
  p: 'pe', q: 'cu', r: 'erre', s: 'ese', t: 'te', v: 'uve', w: 'doble u', x: 'equis', z: 'zeta',
};

const UNIDADES = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(' ');
const DECENAS = ',,,treinta,cuarenta,cincuenta,sesenta,setenta,ochenta,noventa'.split(',');
const CENTENAS = ',ciento,doscientos,trescientos,cuatrocientos,quinientos,seiscientos,setecientos,ochocientos,novecientos'.split(',');

function numeroEnPalabras(n) {
  if (n < 30) return UNIDADES[n];
  if (n < 100) return DECENAS[Math.floor(n / 10)] + (n % 10 ? ` y ${UNIDADES[n % 10]}` : '');
  if (n === 100) return 'cien';
  if (n < 1000) return CENTENAS[Math.floor(n / 100)] + (n % 100 ? ` ${numeroEnPalabras(n % 100)}` : '');
  const [base, uno, varios] = n < 1e6 ? [1000, 'mil', 'mil'] : [1e6, 'un millón', 'millones'];
  const alto = Math.floor(n / base);
  const cabeza = alto === 1 ? uno : `${numeroEnPalabras(alto).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')} ${varios}`;
  return cabeza + (n % base ? ` ${numeroEnPalabras(n % base)}` : '');
}

// Los números enormes (teléfonos, ids) y los que empiezan por 0 se leen cifra a cifra.
const leerCifras = s => (s.length > 9 || (s.length > 1 && s[0] === '0')
  ? [...s].map(c => UNIDADES[c]).join(' ') : numeroEnPalabras(Number(s)));

function normalizar(texto) {
  return texto.normalize('NFC').toLowerCase()
    .replace(/https?:\/\/\S+/g, ' enlace ')
    .replace(/\b\d{1,3}(?:[.,]\d{3})+(?!\d)/g, m => m.replace(/[.,]/g, ''))
    .replace(/(\d+)[.,](\d+)/g, (_, a, b) => ` ${leerCifras(a)} punto ${leerCifras(b)} `)
    .replace(/\d+/g, m => ` ${leerCifras(m)} `)
    .replace(/%/g, ' por ciento ').replace(/\$/g, ' pesos ').replace(/&/g, ' y ')
    .replace(/@/g, ' arroba ').replace(/\+/g, ' más ').replace(/=/g, ' igual ')
    .replace(/[àâäã]/g, 'a').replace(/[èêë]/g, 'e').replace(/[ìîï]/g, 'i').replace(/[òôöõ]/g, 'o').replace(/[ùû]/g, 'u').replace(/ç/g, 's')
    // Risas y gritos interminables: como mucho dos letras iguales seguidas.
    .replace(/([a-zñáéíóúü])\1{2,}/g, '$1$1');
}

function expandirPalabra(p) {
  if (Object.hasOwn(ABREVIATURAS, p)) return ABREVIATURAS[p].split(' ');
  if (!/[aeiouáéíóúüy]/.test(p)) return [...p].flatMap(c => (LETRAS[c] || '').split(' ')).filter(Boolean);
  return [p];
}

const SIN_TILDE = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' };

// Palabra → lista de { c: consonante } y { v: vocal, tonica, debil }.
function fonemas(palabra) {
  const out = [];
  const esV = c => !!c && /[aeiouáéíóúü]/.test(c);
  const suave = c => !!c && /[eiéí]/.test(c);
  for (let i = 0; i < palabra.length; i++) {
    const a = palabra[i], b = palabra[i + 1], par = a + (b || '');
    const con = (c, saltar = 0) => { out.push({ c }); i += saltar; };
    if (esV(a)) out.push({ v: SIN_TILDE[a] || a, tilde: /[áéíóú]/.test(a) });
    else if (par === 'ch') con('C', 1);
    else if (par === 'sh') con('S', 1);
    else if (par === 'll') con('Y', 1);
    else if (par === 'rr') con('R', 1);
    else if (a === 'q') con('k', b === 'u' && suave(palabra[i + 2]) ? 1 : 0);
    else if (par === 'gu' && suave(palabra[i + 2])) con('g', 1);
    else if (a === 'g') con(suave(b) ? 'x' : 'g');
    else if (a === 'c') con(suave(b) ? 's' : 'k');
    else if (a === 'h') continue;
    else if (a === 'j') con('x');
    else if (a === 'z') con('s');
    else if (a === 'v') con('b');
    else if (a === 'ñ') con('N');
    else if (a === 'w') con('w');
    else if (a === 'x') { if (i) con('k'); con('s'); }
    else if (a === 'y') { if (esV(b)) con('Y'); else out.push({ v: 'i' }); }
    else if (a === 'r') con(i === 0 || /[nls]/.test(palabra[i - 1]) ? 'R' : 'r');
    else if (/[a-z]/.test(a)) con(a);
  }
  // Letras dobles sin valor propio (pizza, messi).
  const f = out.filter((x, i) => !(x.c && out[i - 1]?.c === x.c));
  f.forEach((x, i) => {
    if (!x.v || x.tilde || !/[iu]/.test(x.v)) return;
    const ant = f[i - 1], sig = f[i + 1];
    if (sig?.v) x.debil = 'antes';
    else if (ant?.v && !ant.debil && ant.v !== x.v) x.debil = 'despues';
  });
  const nucleos = f.filter(x => x.v && !x.debil);
  const llana = /[aeiouns]$/.test(palabra);
  const tonica = nucleos.find(x => x.tilde) || (llana && nucleos[nucleos.length - 2]) || nucleos[nucleos.length - 1];
  if (tonica && palabra.length > 2) tonica.tonica = true;
  return f;
}

// Fonemas → unidades { kana, vocal, tipo }. tipo: normal, tonica, breve (diptongo), suelta (sin vocal) o vibrante.
function unidades(f) {
  const out = [];
  for (let i = 0; i < f.length; i++) {
    const x = f[i], sig = f[i + 1], sig2 = f[i + 2];
    const tipo = v => (v.debil ? 'breve' : v.tonica ? 'tonica' : 'normal');
    if (x.v) {
      out.push({ kana: KANA[''][ROMANO[x.v]], vocal: x.v, tipo: tipo(x) });
    } else if (sig?.v) {
      let c = x.c;
      if (c === 'R') { out.push({ kana: '巻', vocal: null, tipo: 'vibrante' }); c = 'r'; }
      if (sig.debil === 'antes' && sig.v === 'i' && YOON[c] && YOON_FIN[sig2?.v]) {
        out.push({ kana: YOON[c] + YOON_FIN[sig2.v], vocal: sig2.v, tipo: tipo(sig2) });
        i += 2;
      } else {
        out.push({ kana: KANA[c][ROMANO[sig.v]], vocal: sig.v, tipo: tipo(sig) });
        i++;
      }
    } else {
      out.push({ kana: SUELTA[x.c], vocal: VOCAL_SUELTA[x.c] || 'u', tipo: 'suelta' });
    }
  }
  return out;
}

const llano = p => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Texto → frases [{ fin: ',' | '.' | '?' | '!', unidades }]. Las palabras de `enfasis` se marcan como fuertes.
function analizar(texto, enfasis = []) {
  const fuertes = new Set(enfasis.map(llano));
  const frases = [];
  for (const [, cuerpo, signos] of normalizar(texto).matchAll(/([^.,;:!?…\n]+)([.,;:!?…\n]*)/g)) {
    const palabras = (cuerpo.match(/[a-zñáéíóúü]+/g) || []).flatMap(expandirPalabra);
    const fin = signos.includes('?') ? '?' : signos.includes('!') ? '!' : /^[,;:]/.test(signos) ? ',' : '.';
    // Sin signos de puntuación, Teto toma aire cada 25 palabras.
    for (let i = 0; i < palabras.length; i += 25) {
      const u = palabras.slice(i, i + 25).flatMap(p => {
        const us = unidades(fonemas(p));
        if (fuertes.has(llano(p))) for (const u of us) u.fuerte = true;
        return us;
      });
      if (u.length) frases.push({ fin: i + 25 < palabras.length ? ',' : fin, unidades: u });
    }
  }
  return frases;
}

module.exports = { analizar, normalizar, fonemas, unidades, numeroEnPalabras };
