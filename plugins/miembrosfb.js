// !miembrosfb — cuenta los miembros EXACTOS de un grupo de Facebook mediante scrapping.
//
// Facebook cerró el acceso anónimo a las páginas de grupos: sin sesión devuelven el muro de login.
// Por eso el scraper funciona así:
//   1. Resuelve el enlace corto (share/g/…) al ID numérico del grupo leyendo la cabecera
//      Location con el User-Agent del rastreador interno de Facebook (facebookexternalhit),
//      que Facebook sirve sin login y de forma estable.
//   2. Descarga la página del grupo usando COOKIES DE SESIÓN que la dueña guarda una sola
//      vez (copiadas desde su navegador; recomendable una cuenta secundaria).
//   3. Extrae el recuento exacto de varias posibles ubicaciones del HTML (JSON embebido,
//      aria-labels y texto plano), priorizando números sin aproximar, y filtrando pistas falsas
//      como "5 friends are members" o "234 new this week".
//
// Uso:
//   !miembrosfb <enlace o ID>       → consulta ese grupo
//   !miembrosfb                     → consulta el grupo por defecto (tras guardarlo)
//   !miembrosfb set <enlace o ID>   → guarda el grupo por defecto (dueña)
//   !miembrosfb cookies <texto>     → guarda las cookies de sesión de Facebook (dueña)
//   !miembrosfb avisos on | off     → avisa en este chat al acercarse y al llegar a cada millar (dueña)
//   !miembrosfb estado              → cómo están las cookies y el grupo por defecto (dueña)
//
// Cómo conseguir las cookies (dueña): entra a facebook.com en el navegador, F12 → Red,
// recarga, clic en la primera petición → Copiar → Copiar valor de Cookie, y pégalo tras
// !miembrosfb cookies. Lo mínimo necesario suele ser datr, xs y c_user.

const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { normalizeMessageContent } = require('@whiskeysockets/baileys');

const U = require('../lib/utils');
const Metas = require('../lib/miembrosfb-metas');

const ARCHIVO = 'miembrosfb.json';
const estado = U.loadJSON(ARCHIVO, { cookies: '', grupoDefecto: '' });
const guardar = () => U.saveJSON(ARCHIVO, estado);
estado.avisos ||= {}; // { [chat]: { grupo, meta, cerca } }
estado.apagados ||= {}; // lo mismo de los chats que los apagaron: al volver a encender no se repite lo ya dicho
function encender(chat) {
  estado.avisos[chat] ||= { ...estado.apagados[chat], pausa: true };
  delete estado.apagados[chat];
  guardar();
}
function apagar(chat) {
  if (estado.avisos[chat]?.meta) estado.apagados[chat] = estado.avisos[chat];
  delete estado.avisos[chat];
  guardar();
}
const VIGILAR_MS = 30 * 60e3;

const UA_RASTREADOR = 'facebookexternalhit/1.1';
const UA_NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Cache de resultados por grupo (15 min) para no machacar Facebook
const cache = new Map();
const CACHE_OK = 15 * 60e3;

const fetchT = (url, opts = {}, ms = 15000) => fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });

// ---- Normalizador de cookies: acepta cabecera cruda, cookies.txt Netscape y JSON de extensión ----
const ES_DOMINIO_FB = (dom) => /(^|\.)fb\.com$|(^|\.)facebook\.com$|^facebook\.com$/i.test(String(dom || '').replace(/^#HttpOnly_/i, ''));
const aCabecera = (pares) => {
  const seen = new Map(); // el último valor gana
  for (const [k, v] of pares) if (k) seen.set(k, v);
  return [...seen.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
};

function normalizarCookies(bruto) {
  let s = String(bruto || '').trim();
  if (!s) return '';

  // 1) JSON tipo EditThisCookie: [{name,value,domain,…}]
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        const pares = arr.filter(c => ES_DOMINIO_FB(c.domain)).map(c => [c.name, c.value]);
        if (pares.length) return aCabecera(pares);
      }
    } catch (e) { /* sigue */ }
  }

  // 2) Netscape cookies.txt: líneas con 7 campos separados por tabulación
  const lineasTab = s.split(/\r?\n/).filter(l => l.includes('\t') && !/^#\s/.test(l));
  const paresNet = [];
  for (const l of lineasTab) {
    const campo = l.replace(/^#HttpOnly_/i, '').split('\t');
    if (campo.length >= 7 && ES_DOMINIO_FB(campo[0])) paresNet.push([campo[5], campo.slice(6).join('\t')]);
  }
  if (paresNet.length) return aCabecera(paresNet);

  // 3) Cabecera cruda: c_user=…; xs=… (tolera saltos de línea al pegar)
  s = s.replace(/^cookie:\s*/i, '').replace(/\s*[\r\n]+\s*/g, ' ');
  return /\w+\s*=\s*/.test(s) ? s.trim() : '';
}

// ---- 1. Resolver enlace → ID del grupo ----
function extraerIdEntrada(txt) {
  const s = String(txt || '').trim();
  if (/^\d{5,}$/.test(s)) return s;                       // ya es el ID numérico
  const m = s.match(/facebook\.com\/groups\/([^/?#]+)/i);
  if (m && /^\d+$/.test(m[1])) return m[1];
  return m ? m[1] : (/(share\/g\/[A-Za-z0-9_-]+)/.exec(s)?.[1] || null);
}

async function resolverShare(token) {
  const url = token.startsWith('share/') ? `https://www.facebook.com/${token}/` : token;
  const r = await fetchT(url, { redirect: 'manual', headers: { 'User-Agent': UA_RASTREADOR } });
  const loc = r.headers.get('location') || '';
  const m = loc.match(/facebook\.com\/groups\/([^/?#&]+)/i);
  if (m) return decodeURIComponent(m[1]).replace(/[^\w.-]/g, '');
  // A veces el share lleva a un enlace con vanity (nombre); lo devolvemos tal cual
  if (loc.includes('/groups/')) return null;
  return null;
}

async function idDeGrupo(entrada) {
  const token = extraerIdEntrada(entrada);
  if (!token) return null;
  if (/^\d+$/.test(token) || token.includes('groups/')) return token.replace(/^.*groups\//, '').split('/')[0];
  // entrada = "share/g/xxx" o vanity
  const solo = token.split('/').pop();
  if (/^[A-Za-z0-9_-]+$/.test(token) && !token.includes('/') && !/^\d+$/.test(token) && token.length < 40 && !entrada.includes('share')) {
    return token; // vanity word → se usa como slug del grupo
  }
  if (token.includes('share/')) return resolverShare(token);
  return solo;
}

// ---- 2. Parser del recuento ----
const fmt = (n) => n.toLocaleString('es-ES');

// "1,234" (EN) o "1.234" (ES) → 1234 ; "85" → 85 ; devuelve null si parece decimal difuso
function aEntero(txt) {
  const s = txt.replace(/\u00a0/g, '').trim();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  const m = s.match(/^(\d{1,3})((?:[.,]\d{3})+)$/);       // separadores cada 3 exactos
  if (m) return parseInt(m[1] + m[2].replace(/[.,]/g, ''), 10);
  return null;
}

function aAproximado(txt) {
  const s = txt.replace(/\u00a0/g, '').trim().toLowerCase();
  let m = s.match(/^(\d+([.,]\d+)?)\s*mil\b/);            // "1,2 mil" (antes que la M de millones)
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1000);
  m = s.match(/^(\d+([.,]\d+)?)\s*k$/);                 // "1,2K" / "12k"
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1000);
  m = s.match(/^(\d+([.,]\d+)?)\s*m$/);                 // "1,2M"
  if (m) return Math.round(parseFloat(m[1].replace(',', '.')) * 1e6);
  return null;
}

function parsearMiembros(html) {
  const exactos = new Map();   // valor → nº de apariciones
  const aproximados = new Map();
  const annadir = (mapa, v) => { if (v && v > 0 && v < 5e8) mapa.set(v, (mapa.get(v) || 0) + 1); };

  // A) JSON embebido de Facebook: "memberCount":{"count":1234,...} / "member_count":1234
  for (const m of html.matchAll(/"memberCount"\s*:\s*\{\s*"count"\s*:\s*(\d+)/g)) annadir(exactos, +m[1]);
  for (const m of html.matchAll(/"member_count"\s*:\s*(\d+)/g)) annadir(exactos, +m[1]);
  for (const m of html.matchAll(/"groupFullHeroImage[^"]*"[^}]*?"totalMembers"\s*:\s*(\d+)/g)) annadir(exactos, +m[1]);
  for (const m of html.matchAll(/"totalMembers"\s*:\s*(\d+)/g)) annadir(exactos, +m[1]);

  // B) Página moderna (Comet): "formatted_count_text":"10,8\u00a0mil miembros" o "10.838 miembros"
  for (const m of html.matchAll(/"formatted_count_text"\s*:\s*"([^"]+)"/g)) {
    const s = m[1].replace(/\\u00a0/g, '\u00a0');
    const ex = aEntero(s);
    if (ex) { annadir(exactos, ex); continue; }
    const ap = aAproximado(s);
    if (ap) annadir(aproximados, ap);
  }

  // C) Facepile de cabecera del grupo: si_viewer_can_see_members_facepile… "facepile_profiles":{"count":10821}
  //    Suele llevar el total REAL de miembros: candidato exacto principal de la página nueva
  for (const m of html.matchAll(/"facepile_profiles"\s*:\s*\{\s*"count"\s*:\s*(\d+)/g)) annadir(exactos, +m[1]);

  // D) aria-label / texto plano: "<n> members" o "<n> miembros", excluyendo "friends/amigos are members"
  for (const m of html.matchAll(/([\d][\d.,]*\s*)[\s\u00a0]*(members|miembros)\b/gi)) {
    const antes = html.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    if (/friend|amigo|new|nuevo|sugerencia|pending|requested/.test(antes)) continue;
    const ex = aEntero(m[1]);
    if (ex) { annadir(exactos, ex); continue; }
    const ap = aAproximado(m[1]);
    if (ap) annadir(aproximados, ap);
  }

  // E) "Total members" junto a un número (formato clásico del panel lateral)
  for (const m of html.matchAll(/total (?:members|miembros)[^0-9]{0,40}([\d][\d.,]*)/gi)) annadir(exactos, aEntero(m[1]));

  const mejor = (mapa) => [...mapa.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return { exacto: mejor(exactos), aproximado: mejor(aproximados), testimonios: exactos.size + aproximados.size };
}

// Nombre del grupo
function nombreDelGrupo(html) {
  const og = /<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i.exec(html);
  if (og) return og[1].replace(/&amp;/g, '&');
  const t = /<title>([^<]+)<\/title>/i.exec(html);
  const limpio = t?.[1].trim().replace(/\s*\|\s*Facebook\s*$/, '').trim();
  if (limpio) return limpio.replace(/&amp;/g, '&');
  return null;
}

// Indicios de muro de login / sesión caducada
const esMuroLogin = (html) => /Iniciar sesi[oó]n en Facebook|Log (?:in|Into) Facebook|\/login\//i.test(html.slice(0, 3000));

// ---- 3. Scraper principal ----
async function raspar(entrada) {
  const id = await idDeGrupo(entrada);
  if (!id) throw new Error('No entendí el enlace. Usa el enlace de invitación o el enlace facebook.com/groups/…');

  const key = String(id);
  const c = cache.get(key);
  if (c?.exito && Date.now() - c.t < CACHE_OK) return { ...c, cacheado: true };

  if (!estado.cookies) throw Object.assign(new Error('sin_cookies'), {});

  const cabeceras = {
    // Conjunto EXACTO que Facebook acepta para servir la página real del grupo (validado en producción):
    // sin las cabeceras Sec-Fetch completas responde 400/Error aunque las cookies sean buenas
    'User-Agent': UA_NAVEGADOR,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
    'Accept-Language': 'es-ES,es;q=0.9',
    'Cookie': estado.cookies,
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-User': '?1',
    'DNT': '1',
  };

  // Hosts/origins sobreescribibles para pruebas (FB_HOSTS_TEST="http://localhost:123,www.facebook.com")
  const hosts = (process.env.FB_HOSTS_TEST || 'www.facebook.com,mbasic.facebook.com').split(',').map(h => h.trim());
  const paginas = [];
  for (const host of hosts) {
    try {
      const url = /^[a-z]+:\/\//.test(host) ? `${host}/groups/${id}/` : `https://${host}/groups/${id}/`;
      const r = await fetchT(url, { headers: cabeceras, redirect: 'follow' });
      if (r.ok) {
        const html = await r.text();
        if (html.length > 50) paginas.push({ html, host });
        if (!esMuroLogin(html)) break;
      }
    } catch (e) { /* siguiente */ }
  }
  if (!paginas.length) {
    cache.set(key, { t: Date.now(), exito: false });
    throw new Error('Facebook no devolvió la página. Revisa la conexión o vuelve a poner cookies con *!miembrosfb cookies <…>*');
  }

  if (paginas.every(p => esMuroLogin(p.html))) {
    cache.set(key, { t: Date.now(), exito: false });
    throw new Error('Las cookies caducaron o son inválidas: Facebook devolvió el muro de login. Renuévalas con *!miembrosfb cookies <…>*');
  }

  const html = paginas[0].html;
  const { exacto, aproximado, testimonios } = parsearMiembros(html);
  const nombre = nombreDelGrupo(html);

  if (!exacto && !aproximado) {
    cache.set(key, { t: Date.now(), exito: false });
    throw new Error('Cargó la página pero no vi el contador de miembros (¿grupo privado con esa sesión?).');
  }

  const resultado = {
    t: Date.now(), exito: true, id, nombre,
    exacto, aproximado, testimonios,
    fuente: paginas[0].host,
  };
  // Coherencia: el dato de facepile debe cuadrar con lo que Facebook publica aproximado
  // (ej. 10821 ↔ "10,8 mil"); si no cuadra se marca un aviso para revisar
  if (resultado.exacto && resultado.aproximado) {
    const x = resultado.exacto / 100;
    const cf = Math.floor(resultado.aproximado / 100) - 1, cr = Math.ceil(resultado.aproximado / 100) + 1;
    if (!(x >= cf && x <= cr)) resultado.avisoCoherencia = 'el dato exacto no coincide con la cifra publicada';
  }
  cache.set(key, resultado);
  return resultado;
}

// ---- Avisos al acercarse y al llegar a un número cerrado ----
async function anunciar(sock, r) {
  // Con una cifra aproximada o dudosa no se felicita a nadie
  if (!r.exacto || r.avisoCoherencia) return;
  estado.ultimo = { grupo: r.id, nombre: r.nombre || '', n: r.exacto, t: r.t };
  guardar();
  for (const [chat, antes] of Object.entries(estado.avisos)) {
    const { cfg, texto } = Metas.revisar(antes, r.id, r.exacto);
    if (cfg === antes) continue;
    estado.avisos[chat] = cfg;
    guardar();
    if (texto) {
      await sock.sendMessage(chat, { text: texto }).catch(e => {
        console.error('[MIEMBROSFB] aviso', e.message);
        if (estado.avisos[chat] === cfg) { estado.avisos[chat] = antes; guardar(); } // se reintenta en la próxima consulta
      });
    }
  }
}

async function vigilar(sock) {
  if (!sock?.user || !estado.grupoDefecto || !Object.keys(estado.avisos).length) return;
  try {
    const r = await raspar(estado.grupoDefecto);
    delete estado.fallo;
    await anunciar(sock, r);
  } catch (e) {
    console.error('[MIEMBROSFB] vigilar', e.message);
    // Si caducan las cookies los avisos se paran: se le dice una vez a la dueña
    if (!/cookies/.test(e.message) || /conexión/.test(e.message) || estado.fallo) return;
    estado.fallo = true;
    guardar();
    const nums = U.listarPrincipal(), num = nums.find(n => n.length <= 13);
    if (nums.length) {
      await sock.sendMessage(num ? `${num}@s.whatsapp.net` : `${nums[0]}@lid`, { text: U.aPrefijo('⚠️ Los avisos de *!miembrosfb* están parados: caducaron las cookies de Facebook. Renuévalas con *!miembrosfb cookies*.') }).then(() => true, () => false);
    }
  }
}

// Para la sección de !panel. Las cookies nunca salen de aquí: la página solo sabe si están.
const panel = {
  leer: () => {
    const u = estado.ultimo?.grupo === estado.grupoDefecto ? estado.ultimo : null;
    return {
      ajustes: { grupo: estado.grupoDefecto || '', avisos: Object.keys(estado.avisos) },
      info: { cookies: !estado.cookies ? 'faltan' : estado.fallo ? 'caducadas' : 'ok', cerca: Metas.CERCA, ...(u && { nombre: u.nombre, n: u.n, t: u.t, meta: Metas.siguiente(u.n) }) },
    };
  },
  resolver: idDeGrupo,
  ponerGrupo: id => { estado.grupoDefecto = id; guardar(); },
  // La meta se calcula en la siguiente consulta
  avisar: (chat, si) => (si ? encender(chat) : apagar(chat)),
};

// ---- Cookies desde un mensaje citado ----
const contentCitado = (msg) => normalizeMessageContent(normalizeMessageContent(msg.message)?.extendedTextMessage?.contextInfo?.quotedMessage);

// Texto plano citado (mensaje, caption…)
function textoCitado(msg) {
  const m = contentCitado(msg);
  return (m?.conversation || m?.extendedTextMessage?.text || '').trim();
}

// Documento citado (.txt/.json) → buffer descargándolo de WhatsApp
async function documentoCitado(msg) {
  const m = contentCitado(msg);
  const doc = m?.documentMessage;
  if (!doc || doc.fileLength?.low > 2e6) return null;
  const tipo = (doc.mimetype || '').startsWith('application/json') ? 'document' : 'document';
  const stream = await downloadContentFromMessage(doc, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes).toString('utf8');
}

// Mejor fuente disponible: texto inline > documento citado > texto citado
async function cookiesDeEntrada(resto, msg) {
  if (resto) return { crudo: resto, origen: 'inline' };
  try {
    const doc = await documentoCitado(msg);
    if (doc) return { crudo: doc, origen: 'documento citado' };
  } catch (e) { /* sin documento */ }
  const citado = textoCitado(msg);
  if (citado) return { crudo: citado, origen: 'mensaje citado' };
  return { crudo: '', origen: null };
}

// ---- Comando ----
module.exports = {
  name: 'miembrosfb',
  aliases: ['fbmiembros'],
  vigilar,
  panel,
  empezar: getSock => setInterval(() => vigilar(getSock()), VIGILAR_MS).unref?.(),
  run: async ({ sock, msg, groupJid, senderJids, isOwner, args, reply, abierto, subbot }) => {
    const esRealOwner =
      isOwner ||
      (U.isOwner && U.isOwner(senderJids)) ||
      (U.isFounder && U.isFounder(senderJids)) ||
      (U.OWNERS && senderJids.some(j => U.OWNERS.includes(U.userNum(j))));
    if (!esRealOwner && !abierto) return;

    const sub = (args[0] || '').toLowerCase();
    const resto = args.slice(1).join(' ').trim();

    const AYUDA = [
      '👥 *!miembrosfb — miembros exactos de un grupo de Facebook* (scraper)',
      '',
      '📖 *Cómo funciona*: el bot resuelve tu enlace corto de grupo (share/g/…) al ID interno,',
      'descarga la página del grupo con una sesión guardada y lee el contador exacto del HTML.',
      'Facebook exige sesión iniciada para ver grupos: por eso se guardan cookies UNA vez.',
      '',
      '⚙️ *Configuración inicial (solo tú, mejor por chat privado)*',
      '1. En Kiwi, entra a facebook.com y abre la extensión *Get cookies.txt LOCALLY* → Export.',
      '2. Envíale al bot ese cookies.txt como ARCHIVO y responde a él con `!miembrosfb cookies`',
      '   (también vale pegar el contenido inline, o citar un texto donde lo tengas).',
      '   Acepta cookies.txt Netscape, JSON de extensión o cabecera cruda; filtra lo ajeno a Facebook.',
      '3. `!miembrosfb set https://www.facebook.com/share/g/1ACaiyEhhD/`',
      '',
      '▶️ *Uso diario*',
      '▸ `!miembrosfb` → consulta el grupo por defecto (exacto ✓, caché 15 min)',
      '▸ `!miembrosfb <enlace o ID>` → consulta otro grupo',
      '▸ `!miembrosfb avisos on` / `off` → avisa aquí al acercarse y al llegar a cada millar',
      '▸ `!miembrosfb estado` → cookies y grupo por defecto',
      '▸ `!miembrosfb help` → esta ayuda',
      '',
      '🔧 *Mantenimiento*',
      '▸ Si responde “cookies caducadas”: repite el paso 1–2 de arriba (las cookies de FB duran días/semanas).',
      '▸ Consejo: exporta las cookies con una cuenta SECUNDARIA, nunca con la principal.',
    ].join('\n');

    if (sub === 'help' || sub === 'ayuda') return reply({ text: AYUDA });

    // La sesión de Facebook, el grupo por defecto y los avisos son del staff aunque el comando esté abierto a más gente
    if (['cookies', 'set', 'avisos'].includes(sub) && !esRealOwner) return;

    if (sub === 'cookies') {
      const { crudo, origen } = await cookiesDeEntrada(resto, msg);
      if (!crudo || crudo.length < 10) return reply({ text: [
        '🍪 Tres formas de dármelas:',
        '• *Inline:* `!miembrosfb cookies c_user=…; xs=…; datr=…`',
        '• *Respondiendo a un .txt/.json:* envía el archivo y responde a él con `!miembrosfb cookies`',
        '• *Respondiendo a un texto:* cita el mensaje donde pegaste las cookies y usa `!miembrosfb cookies`',
        '',
        'Formatos: cookies.txt Netscape (Get cookies.txt LOCALLY), JSON de extensión o cabecera cruda. Filtra lo ajeno a Facebook.',
      ].join('\n') });
      const norm = normalizarCookies(crudo);
      if (!norm) return reply({ text: `❌ Encontré ${origen ? 'contenido en el ' + origen : 'el contenido'} pero no pude sacar cookies válidas de ahí. Revisa que sea un cookies.txt completo o la cabecera cruda.` });
      estado.cookies = norm;
      delete estado.fallo;
      guardar();
      const claves = ['datr', 'xs', 'c_user'].filter(k => norm.includes(k + '='));
      return reply({ text: `🍪 Cookies guardadas desde ${origen || 'inline'} (${norm.split('; ').length} cookies${claves.length ? ', detectadas: ' + claves.join(', ') : ''}). Prueba: *!miembrosfb* (o con el enlace del grupo).` });
    }

    if (sub === 'set') {
      if (!resto) return reply({ text: 'Uso: *!miembrosfb set <enlace o ID>*' });
      const id = await idDeGrupo(resto).catch(() => null);
      if (!id) return reply({ text: '❌ No pude resolver ese enlace a un ID de grupo.' });
      estado.grupoDefecto = id;
      guardar();
      return reply({ text: `📌 Grupo por defecto guardado: *${id}*.` });
    }

    if (sub === 'avisos') {
      const accion = resto.toLowerCase();
      if (accion === 'off') {
        apagar(groupJid);
        return reply({ text: '🔕 Ya no avisaré en este chat.' });
      }
      if (accion !== 'on') return reply({ text: U.aPrefijo(`Avisos en este chat: *${estado.avisos[groupJid] ? 'ON' : 'OFF'}*\nUso: *!miembrosfb avisos on* o *off*`) });
      if (subbot) return reply({ text: '⚠️ Actívalos donde esté el bot principal.' });
      if (!estado.grupoDefecto) return reply({ text: U.aPrefijo('⚠️ Primero guarda el grupo: *!miembrosfb set <enlace>*') });
      try {
        const r = await raspar(estado.grupoDefecto);
        if (!r.exacto) return reply({ text: '⚠️ Facebook solo me da una cifra aproximada de ese grupo, así que no puedo avisar bien.' });
        encender(groupJid);
        await reply({ text: `🔔 Avisos activados. *${r.nombre || 'El grupo'}* tiene *${fmt(r.exacto)}* miembros y la próxima meta son *${Metas.cerrado(Metas.siguiente(r.exacto))}*.\nLo miro cada 30 minutos: aviso una vez cuando falten ${Metas.CERCA} o menos, y otra al llegar.` });
        return anunciar(sock, r);
      } catch (e) {
        return reply({ text: U.aPrefijo(/sin_cookies/.test(e.message) ? '⚠️ Faltan las cookies de Facebook: *!miembrosfb cookies*' : `❌ ${e.message}`) });
      }
    }

    if (sub === 'estado') {
      return reply({ text: [
        '⚙️ *Estado de miembrosfb*',
        `▸ Cookies: ${estado.cookies ? 'guardadas (' + estado.cookies.split('; ').length + ' cookies)' : '❌ sin guardar → !miembrosfb cookies <…>'}`,
        `▸ Grupo por defecto: ${estado.grupoDefecto || '❌ sin definir → !miembrosfb set <enlace>'}`,
        `▸ Avisos en este chat: ${estado.avisos[groupJid] ? `ON${estado.avisos[groupJid].meta ? `, próxima meta ${Metas.cerrado(estado.avisos[groupJid].meta)}` : ''}` : 'OFF → !miembrosfb avisos on'}`,
        `▸ Cache activa: ${cache.size} grupo(s)`,
      ].join('\n') });
    }

    const entrada = resto || estado.grupoDefecto;
    if (!entrada) return reply({ text: AYUDA });

    const pensar = await reply({ text: `🔎 Consultando el grupo en Facebook…` });
    const editar = (t) => sock.sendMessage(groupJid, { text: t, edit: pensar.key }).catch(() => {});

    try {
      const r = await raspar(entrada);

      // Respuesta: nombre del grupo + solo el número de miembros
      const linea = `🏷️ *${r.nombre || 'Grupo ' + r.id}*
👥 ${r.exacto ? `*${fmt(r.exacto)}* miembros` : `≈ *${fmt(r.aproximado)}* miembros`}`
        + (r.exacto && !estado.avisos[groupJid] && Metas.casi(r.exacto) ? `\n${Metas.textoCerca(Metas.casi(r.exacto))}` : '');

      try { await sock.sendMessage(groupJid, { text: '', delete: pensar.key }); } catch (e) {}
      await sock.sendMessage(groupJid, { text: linea }, { quoted: msg });
      if (!subbot && r.id === await idDeGrupo(estado.grupoDefecto)) await anunciar(sock, r);
      return;
    } catch (e) {
      if (e.message === 'sin_cookies' || /sin_cookies/.test(e.message)) {
        return editar(['⚠️ Falta configurar la sesión de Facebook (una sola vez):',
          '1. Entra a facebook.com en tu navegador y copia la cabecera *Cookie* (F12 → Red).',
          '2. `!miembrosfb cookies <pegado>`',
          '3. `!miembrosfb set https://www.facebook.com/share/g/1ACaiyEhhD/`'].join('\n'));
      }
      return editar(`❌ ${e.message}`);
    }
  },
};
