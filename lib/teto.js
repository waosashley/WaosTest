// Voz de Kasane Teto con sus bancos UTAU oficiales (https://kasaneteto.jp/utau/).
// Licencia: uso no comercial libre; está PROHIBIDO redistribuir los bancos, por eso no van en el
// repositorio y se descargan de la web oficial a la carpeta de datos la primera vez que hacen falta.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { once } = require('events');
const { spawn } = require('child_process');
const { DATA_DIR } = require('./datos');
const { analizar } = require('./teto-fonetica');

// Cada voz es un banco oficial distinto; `sufijo` es la marca que llevan sus sílabas.
const WEB = 'https://kasaneteto.jp/assets/download/utau/';
const VOCES = {
  normal: {
    dir: 'teto', sufijo: '', zip: 'TETO-tougou-110401.zip',
    sha: '81f84bb0095d2e4b5cf51672e2fc6d461919d19d2cfd883879fdc150c783d142',
    carpetas: { 重音テト単独音: 'cv', 重音テト連続音: 'vcv', 重音テトエクストラ: 'extra' },
  },
  suave: {
    dir: 'teto-suave', sufijo: '弱', zip: 'TETO-jakuongen210725.zip',
    sha: '2872987442c4dfd28d41e69c9d4550979cf48ecdc119451ade2307b952c3938d',
    carpetas: { 重音テト弱単独音: 'cv', 重音テト弱連続音: 'vcv' },
  },
  susurro: {
    dir: 'teto-susurro', sufijo: '囁', zip: 'TETO-sasayakitougou-110917.zip',
    sha: 'da978801f5a19b57cf43c5e9021931567f8e101d4e2c943f911d3b6ef0af6ba1',
    carpetas: { 重音テトささやき単独音: 'cv', 重音テトささやき連続音: 'vcv' },
  },
  grito: {
    dir: 'teto-grito', sufijo: '↑', zip: 'TETO-sakebi-120930.zip',
    sha: 'bc61f7e032779b105c8d0f7a259041e7f12513599225015454eca751373d40fa',
    carpetas: { 重音テト叫び音源: 'vcv' },
  },
};

// tono: semitonos sobre la voz base; ritmo: >1 más lento; viveza: tamaño de los acentos;
// caida: cuánto baja la frase; temblor: vibración en semitonos; volumen: iguala los bancos entre sí.
const ESTILOS = {
  normal: { voz: 'normal', tono: 0, ritmo: 1, viveza: 1, caida: 3, temblor: 0, volumen: 1 },
  feliz: { voz: 'normal', tono: 2, ritmo: 0.93, viveza: 1.7, caida: 1.5, temblor: 0, volumen: 1.1 },
  triste: { voz: 'suave', tono: -2, ritmo: 1.25, viveza: 0.5, caida: 4, temblor: 0.15, volumen: 0.58 },
  sorprendida: { voz: 'grito', tono: 4.5, ritmo: 1, viveza: 1.8, caida: 1, temblor: 0, volumen: 0.65 },
  asustada: { voz: 'susurro', tono: 1.5, ritmo: 0.95, viveza: 1.1, caida: 1, temblor: 0.6, volumen: 1.2 },
  enojada: { voz: 'grito', tono: 2.5, ritmo: 0.95, viveza: 1.4, caida: 4, temblor: 0, volumen: 0.68 },
};
const SR = 44100;
const ms = x => Math.round(x * SR / 1000);

const instalando = new Map();
function instalar(nombre = 'normal') {
  const voz = VOCES[nombre];
  if (fs.existsSync(path.join(DATA_DIR, voz.dir))) return Promise.resolve();
  if (!instalando.has(nombre)) instalando.set(nombre, descargarBanco(voz).finally(() => instalando.delete(nombre)));
  return instalando.get(nombre);
}

async function descargarBanco(voz) {
  const r = await fetch(WEB + voz.zip, { signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error(`la web de Teto respondió ${r.status}`);
  const zip = Buffer.from(await r.arrayBuffer());
  if (crypto.createHash('sha256').update(zip).digest('hex') !== voz.sha) throw new Error('el banco descargado no es el esperado');
  const AdmZip = require('adm-zip');
  const sjis = new TextDecoder('shift_jis');
  const destino = path.join(DATA_DIR, voz.dir);
  const tmp = `${destino}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const e of new AdmZip(zip).getEntries()) {
    const partes = sjis.decode(e.rawEntryName).split('/');
    const nombre = partes.pop();
    const carpeta = voz.carpetas[partes.pop()] || '';
    if (!(carpeta ? /\.(wav|frq|ini)$/ : /\.txt$/).test(nombre) || /[\\/]/.test(nombre)) continue;
    fs.mkdirSync(path.join(tmp, carpeta), { recursive: true });
    fs.writeFileSync(path.join(tmp, carpeta, nombre), e.getData());
  }
  fs.renameSync(tmp, destino);
}

const indices = new Map();
function cargarIndice(nombre) {
  if (indices.has(nombre)) return indices.get(nombre);
  const { dir, carpetas } = VOCES[nombre];
  const nuevo = new Map();
  for (const carpeta of Object.values(carpetas)) {
    const base = path.join(DATA_DIR, dir, carpeta);
    const ini = new TextDecoder('shift_jis').decode(fs.readFileSync(path.join(base, 'oto.ini')));
    for (const linea of ini.split(/\r?\n/)) {
      const m = linea.match(/^(.+\.wav)=([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*)$/);
      if (!m || nuevo.has(m[2])) continue;
      const [inicio, , , pre, solape] = m.slice(3).map(Number);
      nuevo.set(m[2], { archivo: path.join(base, m[1]), inicio, pre, solape, vcv: /^[aiueon] /.test(m[2]) });
    }
  }
  indices.set(nombre, nuevo);
  return nuevo;
}

// Busca la sílaba en la voz pedida y, si le falta, en la normal.
function buscar(voz, vocal, kana) {
  for (const nombre of new Set([voz, 'normal'])) {
    const idx = cargarIndice(nombre), s = VOCES[nombre].sufijo;
    const o = (vocal && idx.get(`${vocal} ${kana}${s}`)) || idx.get(vocal === null ? `- ${kana}${s}` : kana + s) || idx.get(kana + s);
    if (o) return o;
  }
  return null;
}

// Lee un wav del banco y marca cada periodo de la voz (o cada 5 ms donde no hay voz).
function cargarMuestra(archivo) {
  const b = fs.readFileSync(archivo);
  const p = b.indexOf('data', 12, 'latin1');
  const n = Math.min(b.readUInt32LE(p + 4), b.length - p - 8) >> 1;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = b.readInt16LE(p + 8 + i * 2) / 32768;

  const frq = fs.readFileSync(archivo.replace(/\.wav$/, '_wav.frq'));
  const salto = frq.readInt32LE(8), cuadros = (frq.length - 40) >> 4;
  const periodo = i => {
    const k = Math.min(cuadros - 1, Math.round(i / salto));
    const f = frq.readDoubleLE(40 + 16 * k);
    return f > 180 && f < 500 ? SR / f : 0;
  };
  // Versión suavizada: solo sirve para que las marcas caigan siempre en el mismo pico de la onda.
  const suave = new Float32Array(n);
  let suma = 0;
  for (let i = 0; i < n; i++) {
    suma += x[i] - (i >= 41 ? x[i - 41] : 0);
    if (i >= 20) suave[i - 20] = suma;
  }
  const marcas = [];
  let i = 0, conVoz = false;
  while (i < n) {
    const P = periodo(i);
    if (P) {
      const [desde, hasta] = conVoz ? [i - P * 0.2, i + P * 0.2] : [i, i + P];
      let mejor = Math.max(0, Math.round(desde));
      for (let j = mejor; j < Math.min(n, hasta); j++) if (suave[j] > suave[mejor]) mejor = j;
      marcas.push({ en: mejor, P });
      i = Math.round(mejor + P);
    } else {
      marcas.push({ en: i, P: 0 });
      i += ms(5);
    }
    conVoz = !!P;
  }
  return { x, marcas };
}

const DURACION = { normal: 94, tonica: 144, breve: 38, suelta: 7, vibrante: 0 };

// Elige la grabación de cada unidad y la coloca en el tiempo (todo en ms).
function planificar(frases, estilo) {
  const plan = [], tonos = [];
  let t = 30;
  for (const { fin, unidades } of frases) {
    let vocal = null;
    const inicioFrase = t;
    const propios = [];
    unidades.forEach((u, i) => {
      const ultima = i === unidades.length - 1;
      const o = buscar(estilo.voz, vocal, u.kana);
      if (!o) return;
      const desde = o.inicio + (o.vcv ? o.solape : 0);
      const nucleo = o.inicio + o.pre;
      let ataque, dura = DURACION[u.tipo];
      if (u.tipo === 'vibrante') ataque = 75;
      else ataque = Math.min(nucleo - desde, o.vcv ? Math.min(150, (nucleo - desde) * 0.9) : 110);
      if (u.tipo === 'suelta') {
        if (u.kana === 'ん') dura = 40;
        else if (u.kana === 'す') dura = -8;
        else if (u.kana === 'る') dura = 22;
      }
      if (dura > 0) dura *= estilo.ritmo * (u.fuerte ? 1.25 : 1);
      ataque *= estilo.ritmo;
      if (ultima && u.tipo !== 'suelta') dura = Math.max(dura, 60) + (fin === ',' ? 60 : 110) * estilo.ritmo;
      plan.push({ o, desde, nucleo: u.tipo === 'vibrante' ? desde + 75 : nucleo, t, ataque, fin: t + ataque + dura, corta: ultima });
      if (u.tipo !== 'suelta' && u.tipo !== 'vibrante') propios.push({ t: t + ataque + dura / 2, tonica: u.tipo === 'tonica', fuerte: u.fuerte });
      t += ataque + dura;
      vocal = u.tipo === 'suelta' && u.kana !== 'ん' ? null : u.vocal;
      // Tras una consonante suelta se entra con la sílaba simple, no con la de comienzo de frase.
      if (vocal === null) vocal = '';
    });
    const largo = Math.max(1, t - inicioFrase);
    const viveza = (fin === '!' || fin === '?' ? 3.5 : 2.5) * estilo.viveza;
    propios.forEach((p, i) => {
      let st = estilo.tono + estilo.caida * (0.5 - (p.t - inicioFrase) / largo) + (p.tonica ? viveza * (p.fuerte ? 1.6 : 1) : 0);
      if (i === propios.length - 1) st += fin === '?' ? 7 : fin === ',' ? 2 : -2;
      tonos.push({ t: p.t, st });
    });
    t += (fin === ',' ? 170 : 330) * estilo.ritmo;
  }
  return { plan, tonos, total: t };
}

// Une las grabaciones con PSOLA: cambia duración y tono periodo a periodo, sin alterar el timbre.
function sintetizar(frases, estilo = ESTILOS.normal) {
  const { plan, tonos, total } = planificar(frases, estilo);
  const N = ms(total);
  let k = 0;
  const hz = t => {
    while (k < tonos.length - 1 && tonos[k + 1].t < t) k++;
    const a = tonos[k], b = tonos[k + 1] || a;
    if (!a) return 295;
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const temblor = estilo.temblor * Math.sin(2 * Math.PI * 6.5 * t / 1000);
    return 295 * 2 ** ((a.st + (b.st - a.st) * f + temblor) / 12);
  };
  // Las marcas de salida son comunes a todas las unidades: así los cruces entre ellas quedan en fase.
  const pulsos = [];
  for (let i = 0; i < N; i += SR / hz(i * 1000 / SR)) pulsos.push(Math.round(i));
  const ruido = [];
  for (let i = 0; i < N; i += ms(5)) ruido.push(i);

  const salida = new Float32Array(N);
  const cache = new Map();
  const primeroDesde = (lista, v) => {
    let a = 0, b = lista.length;
    while (a < b) { const m = (a + b) >> 1; if (lista[m] < v) a = m + 1; else b = m; }
    return a;
  };
  plan.forEach((u, n) => {
    if (!cache.has(u.o.archivo)) cache.set(u.o.archivo, cargarMuestra(u.o.archivo));
    const { x, marcas } = cache.get(u.o.archivo);
    const cruce = 22;
    const ini = ms(u.t), finU = Math.min(N, ms(u.fin + (u.corta ? 0 : cruce)));
    const margen = ms(8);
    const base = ini - margen;
    const buf = new Float32Array(finU - ini + 2 * margen), peso = new Float32Array(buf.length);
    const fuente = i => {
      const t = i * 1000 / SR - u.t;
      return ms(t < u.ataque ? u.desde + t * (u.nucleo - u.desde) / u.ataque : u.nucleo + t - u.ataque);
    };
    const grano = (destino, voz) => {
      const s = fuente(destino);
      let a = 0, b = marcas.length - 1;
      while (a < b) { const m = (a + b) >> 1; if (marcas[m].en < s) a = m + 1; else b = m; }
      if (a && s - marcas[a - 1].en < marcas[a].en - s) a--;
      const m = marcas[a];
      if (!!m.P !== voz) return;
      const centro = voz ? m.en : s;
      const R = Math.round(m.P || ms(5));
      for (let j = -R; j < R; j++) {
        const d = destino + j - base, o = centro + j;
        if (d < 0 || d >= buf.length || o < 0 || o >= x.length) continue;
        const w = 0.5 + 0.5 * Math.cos(Math.PI * j / R);
        buf[d] += x[o] * w;
        peso[d] += w;
      }
    };
    for (const [lista, voz] of [[pulsos, true], [ruido, false]]) {
      for (let i = primeroDesde(lista, base); i < lista.length && lista[i] < finU + margen; i++) grano(lista[i], voz);
    }
    const previa = plan[n - 1];
    const entra = ms(previa && !previa.corta ? cruce : 4), sale = ms(u.corta ? 70 : cruce);
    for (let i = ini; i < finU; i++) {
      const g = Math.min(1, (i - ini) / entra, (finU - i) / sale);
      salida[i] += g * buf[i - base] / Math.max(0.5, peso[i - base]);
    }
  });

  const pcm = Buffer.alloc(N * 2);
  for (let i = 0; i < N; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, salida[i] * estilo.volumen)) * 32000), i * 2);
  return pcm;
}

// Genera la voz en otro proceso, para no pausar el bot con textos largos, y va pasando el PCM
// (mono, 16 bits, 44100 Hz) a `destino`. Devuelve false si el texto no tiene nada que se pueda leer.
async function hablar({ texto, emocion = 'normal', enfasis = [] }, destino) {
  if (!analizar(texto).length) return false;
  await instalar();
  try {
    await instalar(ESTILOS[emocion].voz);
  } catch (e) {
    console.error('[TETO] Uso la voz normal:', e.message);
    emocion = 'normal';
  }
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [__filename], { stdio: ['pipe', 'pipe', 'pipe'] });
    try { os.setPriority(p.pid, 10); } catch {}
    let err = '';
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {});
    destino.once('close', () => p.kill());
    p.on('error', reject);
    p.on('close', c => (c === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || 'se interrumpió la voz'))));
    p.stdout.pipe(destino);
    p.stdin.end(JSON.stringify({ texto, emocion, enfasis }));
  });
  return true;
}

if (require.main === module) {
  (async () => {
    const { texto, emocion, enfasis } = JSON.parse(fs.readFileSync(0, 'utf8'));
    const frases = analizar(texto, enfasis);
    for (let i = 0; i < frases.length; i += 8) {
      if (!process.stdout.write(sintetizar(frases.slice(i, i + 8), ESTILOS[emocion]))) await once(process.stdout, 'drain');
    }
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}

module.exports = { hablar, instalar, sintetizar, VOCES, ESTILOS, SR };
