const fs = require('node:fs');
const path = require('node:path');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');

// !doxxear2: doxx real a partir del número de teléfono, cruzando varias fuentes:
//
//   1. Base de Google libphonenumber (libphonenumber-js/max): validez, tipo de línea,
//      formatos E.164/nacional/internacional/tel: y detección de patrones.
//   2. Datos geográficos de libphonenumber (libphonenumber-geo-carrier): operadora
//      asignada originalmente a ese rango de números, ciudad/provincia del prefijo
//      y zona(s) horaria(s) IANA.
//   3. Dataset mundial de países (mledoze/countries, volcado en dox2-paises.json):
//      capital, región, moneda con símbolo, idiomas oficiales, dominio de internet,
//      superficie, vecinos, miembro de ONU. 100% offline.
//   4. Reloj real vía Intl: qué hora es AHORA en la zona horaria del objetivo y si
//      probablemente está durmiendo.
//   5. Filtración directa de WhatsApp: número registrado, JID/LID, foto de perfil
//      real (se adjunta), estado "info", cuenta de empresa, última conexión,
//      grupos en común con el bot y rol en este grupo.
//   6. Fuente opcional en vivo: si existe NUMVERIFY_API_KEY en el entorno, consulta
//      numverify.com (HLR) para operadora y tipo de línea actuales; si no, se omite.

const { parsePhoneNumberFromString: parseFull } = require('libphonenumber-js/max');
const { geocoder, carrier, timezones } = require('libphonenumber-geo-carrier');
const PAISES = require('./dox2-paises.json');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const intentar = async (fn) => { try { return await fn(); } catch (e) { return null; } };

const TIPO_LINEA = {
  MOBILE: '📱 móvil',
  FIXED_LINE: '☎️ línea fija',
  FIXED_LINE_OR_MOBILE: '📱☎️ fija o móvil',
  VOIP: '💻 VoIP (llamadas por internet)',
  PREMIUM_RATE: '💰 tarifa premium',
  TOLL_FREE: '🆓 gratuito (800/900)',
  SHARED_COST: '🏦 costo compartido',
  PERSONAL: '👤 número personal',
  PAGER: '📟 buscapersonas',
  UAN: '🏢 número corporativo (UAN)',
  VOICEMAIL: '📭 buzón de voz',
};

const CCA3_ES = {}; // cca3 → nombre en español, para traducir las fronteras
for (const [iso, p] of Object.entries(PAISES)) CCA3_ES[iso.toUpperCase()] = p.n;

// Traducción de idiomas oficiales comunes (los que trae el dataset)
const IDIOMA_ES = { spanish:'español', english:'inglés', french:'francés', german:'alemán', italian:'italiano', portuguese:'portugués', dutch:'neerlandés', chinese:'chino', mandarin:'mandarín', japanese:'japonés', korean:'coreano', russian:'ruso', arabic:'árabe', hindi:'hindi', bengali:'bengalí', urdu:'urdu', turkish:'turco', indonesian:'indonesio', malay:'malayo', thai:'tailandés', vietnamese:'vietnamita', swahili:'suajili', quechua:'quechua', aymara:'aimara', guaraní:'guaraní', romansh:'romanche', catalan:'catalán', galician:'gallego', basque:'euskera', creole:'criollo', amharic:'amárico', somali:'somlí', hausa:'hausa', yoruba:'yoruba', fula:'fula', persian:'persa (farsi)', dari:'darí', pashto:'pastún', hebrew:'hebreo', greek:'griego', polish:'polaco', czech:'checo', slovak:'eslovaco', hungarian:'húngaro', romanian:'rumano', bulgarian:'búlgaro', croatian:'croata', serbian:'serbio', bosnian:'bosnio', albanian:'albanés', macedonian:'macedonio', slovene:'esloveno', lithuanian:'lituano', latvian:'letón', estonian:'estonio', finnish:'finés', swedish:'sueco', norwegian:'noruego', danish:'danés', icelandic:'islandés', nepali:'nepalí', sinhala:'cingalés', tamil:'tamil', burmese:'birmano', khmer:'jemer', lao:'lao', mongolian:'mongol', ukrainian:'ucraniano', belarusian:'bielorruso', georgian:'georgiano', armenian:'armenio', azerbaijani:'azerí', kazakh:'kazajo', uzbek:'uzbeco', afrikaans:'afrikáans', zulu:'zulú', xhosa:'xhosa' };
const tradIdiomas = (lista) => (lista || []).map(i => IDIOMA_ES[String(i).toLowerCase()] || i);

function bandera(iso) {
  if (!iso || iso.length !== 2) return '';
  return String.fromCodePoint(...[...iso.toUpperCase()].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
}

// Parsear robusto: acepta el formato de JID mexicano con el "1" intermedio (521…) y elige siempre
// la interpretación cuyo tipo de línea esté clasificado, o la primera válida
function analizar(numero) {
  const limpio = String(numero || '').replace(/\D/g, '');
  if (!limpio) return null;
  const intentos = ['+' + limpio];
  // México: los JID antiguos traen 52 + 1 + 10 dígitos; hoy la numeración correcta es 52 + 10
  if (limpio.startsWith('521') && limpio.length === 13) intentos.push(`+52${limpio.slice(3)}`);
  if (limpio.startsWith('521') && limpio.length === 12) intentos.push(`+52${limpio.slice(3)}`);
  let primera = null;
  for (const s of intentos) {
    const n = parseFull(s);
    if (!n || !n.country) continue;
    if (!primera) primera = n;
    if (n.isValid()) return n;
  }
  return primera;
}

// Formatea números grandes con separador de miles
const mil = (n) => (typeof n === 'number' ? n.toLocaleString('es-ES') : String(n));

// Hora local AHORA en una zona IANA + si es de día
function horaLocal(zona) {
  try {
    const f = new Intl.DateTimeFormat('es-ES', { timeZone: zona, hour: '2-digit', minute: '2-digit', hour12: false });
    const d = new Intl.DateTimeFormat('es-ES', { timeZone: zona, weekday: 'long', day: 'numeric', month: 'long' });
    const hora = f.format(new Date());
    const h = parseInt(hora.split(':')[0], 10) % 24;
    return { hora, fecha: d.format(new Date()), desperto: h >= 7 && h < 21, simbolo: h >= 7 && h < 21 ? '☀️ día' : '🌙 probablemente durmiendo' };
  } catch (e) { return null; }
}

function curiosidadesDeDigitos(numero) {
  const d = String(numero || '').split('').map(Number);
  if (d.length < 6) return [];
  const suma = d.reduce((a, b) => a + b, 0);
  const out = [];
  out.push(`▸ Suma de sus ${d.length} dígitos: ${suma}${suma % 3 === 0 ? ' (divisible entre 3)' : ''}${suma % 9 === 0 ? ' y entre 9' : ''}`);
  const freq = {};
  for (const x of d) freq[x] = (freq[x] || 0) + 1;
  const masRepetido = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
  if (masRepetido[1] >= 3) out.push(`▸ Dígito dominante: el ${masRepetido[0]} aparece ${masRepetido[1]} veces`);
  const palindromo = [...numero].reverse().join('') === String(numero);
  if (palindromo) out.push('▸ ¡Es un palíndromo!');
  const serie = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  if (serie) out.push('▸ Los dígitos van en serie ascendente consecutiva');
  return out;
}

// Consulta HLR en vivo SOLO si hay clave de numverify configurada
async function hlrEnVivo(numero) {
  const key = process.env.NUMVERIFY_API_KEY;
  if (!key) return null;
  const r = await intentar(() => fetch(`http://apilayer.net/api/validate?access_key=${encodeURIComponent(key)}&number=${encodeURIComponent(numero)}&format=1`, { signal: AbortSignal.timeout(7000) }).then(res => res.ok ? res.json() : null));
  if (!r || r.success === false || !r.valid) return null;
  const bits = [r.carrier && `operadora actual: *${r.carrier}*`, r.line_type && `tipo: ${r.line_type}`].filter(Boolean);
  return bits.length ? bits.join(' · ') : 'válida según HLR';
}

// ---- Suscribe a la presencia del objetivo y espera la primera actualización ----
function presenciaDe(sock, jid) {
  return new Promise((resolve) => {
    let listo = false;
    const fin = (valor) => { if (listo) return; listo = true; sock.ev.off('presence.update', manejar); resolve(valor); };
    const manejar = ({ presences }) => {
      const p = presences?.[jid] ?? Object.values(presences || {})[0];
      if (p) fin(p);
    };
    sock.ev.on('presence.update', manejar);
    sock.presenceSubscribe(jid).catch(() => fin(null));
    setTimeout(() => fin(null), 4500);
  });
}

// ---- Descarga la foto de perfil real (buffer) ----
async function fotoBuffer(sock, jid) {
  const url = await intentar(() => sock.profilePictureUrl(jid, 'image'));
  if (!url) return null;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 5000 ? buf : null;
  } catch (e) { return null; }
}

module.exports = {
  name: 'doxxear2',
  aliases: ['dox2', 'doxxeo2'],
  run: async ({ sock, msg, groupJid, senderJids, isOwner, getTarget, reply }) => {
    const isRealOwner =
      isOwner ||
      (U.isOwner && U.isOwner(senderJids)) ||
      (U.isFounder && U.isFounder(senderJids)) ||
      (U.OWNERS && senderJids.some(j => U.OWNERS.includes(U.userNum(j))));

    if (!isRealOwner) return;

    const target = getTarget();
    if (!target) return reply({ text: 'Uso: *!doxxear2 @usuario*' });

    // La dueña principal no se doxxea: se ignora en silencio
    let targetEsPrincipal = U.esPrincipalVerdadera(target);
    if (!targetEsPrincipal && target.endsWith('@lid')) {
      const pn = await sock.signalRepository?.lidMapping?.getPNForLID(target).catch(() => null);
      targetEsPrincipal = !!pn && U.esPrincipalVerdadera(pn);
    }
    if (targetEsPrincipal) return;

    const mentionTag = '@' + target.split('@')[0];

    // Progresión dramática mientras se reúnen los datos de verdad
    const sent = await sock.sendMessage(groupJid, {
      text: `📡 Conectando con los servidores de WhatsApp sobre ${mentionTag}...`,
      mentions: [target],
    }, { quoted: msg });
    const editar = async (t) => { try { await sock.sendMessage(groupJid, { text: t, edit: sent.key, mentions: [target] }); } catch (e) {} };
    const hecho = (fase) => editar(fase);

    // ============ FASE 1: resolver JID ↔ número ============
    await hecho(`📡 Conectando con los servidores de WhatsApp sobre ${mentionTag}...\n🔎 Resolviendo JID ↔ número...`);
    await sleep(400);

    let pn = target.endsWith('@s.whatsapp.net') ? target : null;
    let lid = target.endsWith('@lid') ? target : null;
    if (target.endsWith('@lid')) {
      const resolvido = await intentar(() => sock.signalRepository?.lidMapping?.getPNForLID(target));
      if (resolvido) pn = resolvido;
    } else if (pn) {
      const lidRes = await intentar(() => sock.signalRepository?.lidMapping?.getLIDForPN?.(pn));
      if (lidRes) lid = lidRes;
    }
    const numero = pn ? pn.split('@')[0].split(':')[0] : (lid ? null : target.split('@')[0]);
    const sufijoDispositivo = (pn || target || '').match(/:(\d+)@/);
    const soloDigitos = numero ? numero.replace(/\D/g, '') : '';

    // ============ FASE 2: verificar contra WhatsApp ============
    await hecho(`🔎 JID resuelto.\n✅ Verificando registro en WhatsApp...`);
    let existe = null, jidConfirmado = null;
    if (numero) {
      const verificado = await intentar(() => sock.onWhatsApp(`${numero}@s.whatsapp.net`));
      if (verificado?.length) {
        existe = !!verificado[0].exists;
        jidConfirmado = verificado[0].jid || null;
        if (existe && !pn) pn = verificado[0].jid;
      }
    }

    // ============ FASE 3: análisis técnico del número (libphonenumber) ============
    await hecho(`✅ Registro confirmado (${existe === true ? 'existe' : 'no respondió'}).\n📊 Analizando el número con la base de Google (libphonenumber)...`);
    const num = analizar(numero);

    // ============ FASE 4: geografía y operadora del prefijo ============
    await hecho(`📊 Análisis técnico listo.\n📞 Consultando operadora y geografía del prefijo...`);
    const [car, geo, tz] = num
      ? await Promise.all([carrier(num), geocoder(num, 'es'), timezones(num)])
      : [null, null, null];

    // ============ FASE 5: datos del país + hora local real ============
    await hecho(`📞 Operadora: ${car || 'sin datos de rango'}.\n🌍 Cruzando con el censo de países...`);
    const paisIso = num?.country || null;
    const pais = paisIso ? (PAISES[paisIso] || null) : null;
    const tzPrincipal = tz?.[0] || null;
    const hora = tzPrincipal ? horaLocal(tzPrincipal) : null;

    // ============ FASE 6: perfil real de WhatsApp ============
    await hecho(`🌍 País identificado${pais ? ': ' + pais.n : ''}.\n👤 Tirando del perfil público de WhatsApp...`);
    const [fotoBuf, estado, negocio] = await Promise.all([
      fotoBuffer(sock, pn || target),
      intentar(() => sock.fetchStatus(pn || target)),
      intentar(() => sock.getBusinessProfile(pn || target)),
    ]);
    const estadoTexto = Array.isArray(estado) ? estado[0]?.status?.status : estado?.status;

    // ============ FASE 7: presencia real ============
    await hecho(`👤 Perfil capturado${fotoBuf ? ' (¡con foto!)' : ''}.\n🕒 Rastreando actividad y última conexión...`);
    const presencia = await presenciaDe(sock, pn || target);

    // ============ FASE 8: grupos en común ============
    await hecho(`🕒 Actividad registrada.\n👥 Cruzando grupos...`);
    const todosGrupos = await intentar(() => sock.groupFetchAllParticipating());
    const idsBusqueda = new Set([target, pn, lid, jidConfirmado].filter(Boolean));
    const numBuscado = soloDigitos ? U.userNum(soloDigitos) : null;
    const gruposComunes = (todosGrupos ? Object.values(todosGrupos) : []).filter(g =>
      g.participants?.some(x => idsBusqueda.has(x.id) || idsBusqueda.has(x.lid) ||
        (x.phoneNumber && idsBusqueda.has(x.phoneNumber)) ||
        (numBuscado && x.id && U.userNum(x.id) === numBuscado) ||
        (numBuscado && x.lid && U.userNum(x.lid) === numBuscado))
    ) || [];

    let rolAqui = null;
    const metaAqui = groupJid?.endsWith('@g.us') ? await intentar(() => sock.groupMetadata(groupJid)) : null;
    if (metaAqui) {
      const p = metaAqui.participants?.find(x => idsBusqueda.has(x.id) || idsBusqueda.has(x.lid) ||
        U.userNum(x.id || '') === numBuscado || U.userNum(x.lid || '') === numBuscado);
      rolAqui = p ? (p.admin === 'admin' ? 'admin' : p.admin === 'superadmin' ? 'superadmin' : 'miembro') : null;
    }

    // ============ FASE 9 (opcional): HLR en vivo ============
    let hlr = null;
    if (process.env.NUMVERIFY_API_KEY && soloDigitos) {
      await hecho(`👥 Grupos en común: ${gruposComunes.length}.\n📞 Consultando HLR de operadora en vivo...`);
      hlr = await hlrEnVivo(num ? num.number.replace('+', '') : soloDigitos);
    }

    // ================= REDACTAR INFORME =================
    const L = [];
    L.push(`🎯 *DOXX REAL — todo verificado, nada inventado*`);
    L.push(`_${mentionTag}_`);

    // --- Análisis técnico del número ---
    L.push('');
    L.push('☎️ *Análisis técnico del número* (base de Google libphonenumber)');
    if (num) {
      const tipo = num.getType();
      L.push(`▸ Válido: *${num.isValid() ? 'sí ✔️' : 'no ❌'}* · Posible: ${num.isPossible() ? 'sí' : 'no'}`);
      L.push(`▸ Tipo de línea: ${tipo ? (TIPO_LINEA[tipo] || tipo) : 'sin clasificar en su país'}`);
      L.push(`▸ Formato nacional: \`${num.formatNational()}\``);
      L.push(`▸ Formato internacional: \`${num.formatInternational()}\``);
      L.push(`▸ E.164: \`${num.number}\` · URI: \`tel:${num.number}\``);
      L.push(`▸ Dígitos nacionales: ${num.nationalNumber.toString().length} · Prefijo país: +${num.countryCallingCode} (${paisIso})`);
      if (car) L.push(`▸ Operadora del rango: *${car}*`);
      if (geo) L.push(`▸ Ubicación del prefijo: ${geo}`);
    } else if (soloDigitos) {
      L.push(`▸ Número crudo: +${soloDigitos} — no reconocido por libphonenumber`);
    }

    // --- País ---
    if (pais) {
      L.push('');
      L.push(`🌍 *Perfil del país* (dataset mundial, ${bandera(paisIso)} ${paisIso})`);
      L.push(`▸ ${pais.n} — ${pais.of}`);
      if (pais.cap) L.push(`▸ Capital: ${pais.cap} · Región: ${pais.reg} (${pais.cont})`);
      if (pais.mon?.length) L.push(`▸ Moneda: ${pais.mon.map(m => `${m[1]} (${m[0]} ${m[2] ? '"' + m[2] + '"' : ''})`.trim()).join(' · ')}`);
      if (pais.idiom?.length) L.push(`▸ Idiomas: ${tradIdiomas(pais.idiom).join(', ')}`);
      if (pais.tld?.length) L.push(`▸ Dominio de internet: ${pais.tld.join(' · ')}${pais.gen ? ` · Gentilicio: ${pais.gen}` : ''}`);
      if (pais.km2) L.push(`▸ Superficie: ${mil(pais.km2)} km²${pais.ind ? ' · Miembro de la ONU' : ''}`);
      if (pais.fron) L.push(`▸ Limita con: ${pais.fron.join(', ')}`);
      if (hora) L.push(`▸ Zona horaria: \`${tzPrincipal}\` → ahí son las *${hora.hora}* del ${hora.fecha} (${hora.simbolo})`);
      if (pais.coord) L.push(`▸ Centro geográfico: ${pais.coord[0]}, ${pais.coord[1]} → https://www.google.com/maps/search/?api=1&query=${pais.coord[0]},${pais.coord[1]}`);
    }

    // --- HLR opcional ---
    if (hlr) {
      L.push('');
      L.push('📞 *HLR en vivo* (numverify)');
      L.push(`▸ ${hlr}`);
    }

    // --- WhatsApp ---
    L.push('');
    L.push('💬 *Filtración directa de WhatsApp*');
    L.push(existe === true ? '▸ ✔️ Número registrado y activo en WhatsApp'
      : existe === false ? '▸ ❌ NO está registrado en WhatsApp'
      : '▸ Registro no verificable');
    if (soloDigitos) L.push(`▸ Chat directo: https://wa.me/${soloDigitos}`);
    L.push(`▸ JID PN: ${pn || jidConfirmado || 'no disponible'}`);
    L.push(`▸ LID interno: ${lid || 'no disponible'}`);
    if (sufijoDispositivo) L.push(`▸ Tiene sesión adicional vinculada (dispositivo :${sufijoDispositivo[1]}, p. ej. WhatsApp Web)`);
    const nombreGuardado = Nombres.conocido(target, pn, lid);
    if (nombreGuardado) L.push(`▸ Nombre con el que escribió al bot alguna vez: *${nombreGuardado}*`);
    L.push(fotoBuf ? '▸ Foto de perfil: ✔️ pública, se adjunta abajo' : '▸ Foto de perfil: privada o sin foto');
    L.push(`▸ Estado ("info"): ${estadoTexto ? `"${estadoTexto}"` : 'privado o vacío'}`);
    if (negocio && typeof negocio === 'object') {
      const negTxt = [negocio.category, negocio.description, negocio.website?.[0], negocio.email].filter(Boolean).join(' · ');
      if (negTxt) L.push(`▸ Cuenta de EMPRESA: ${negTxt}`);
    }

    // --- Actividad ---
    L.push('');
    L.push('🕒 *Actividad*');
    L.push(`▸ Presencia: ${presencia?.lastKnownPresence || 'no compartida'}`);
    L.push(presencia?.lastSeen
      ? `▸ Última conexión: ${new Date(presencia.lastSeen * 1000).toLocaleString('es-ES')}`
      : '▸ Última conexión: privada');
    if (hora) L.push(`▸ Respecto a SU hora local: ${presencia?.lastSeen ? 'visto ' + new Date(presencia.lastSeen * 1000).toISOString() + ' UTC' : hora.desperto ? 'debería estar despierto ahora' : 'debería estar dormido ahora'}`);

    // --- Grupos ---
    L.push('');
    L.push('👥 *Rastro en grupos*');
    L.push(gruposComunes.length
      ? `▸ Comparte ${gruposComunes.length} grupo(s) con el bot: ${gruposComunes.slice(0, 10).map(g => g.subject).join(', ')}${gruposComunes.length > 10 ? ` (+${gruposComunes.length - 10} más)` : ''}`
      : '▸ El bot no comparte ningún otro grupo con esta persona');
    if (rolAqui) L.push(`▸ En este grupo: *${rolAqui}*`);
    if (U.isBotOwner(target, pn)) L.push('▸ ⭐ Es de la casa (staff del bot)');

    // --- Curiosidades numéricas (solo la parte nacional del número) ---
    const curios = curiosidadesDeDigitos(num ? num.nationalNumber.toString() : soloDigitos);
    if (curios.length) {
      L.push('');
      L.push('🔢 *Filtro numérico*');
      L.push(...curios);
    }

    L.push('');
    L.push('_Fuentes: libphonenumber (Google) + geo/carrier BSD, dataset países mledoze, reloj Intl y consultas vivas a WhatsApp_' + (hlr ? ' + numverify' : '') + '. 🐛');

    // Mandar la foto real primero (si hay) y luego el informe completo editando el mensaje
    if (fotoBuf) {
      await sock.sendMessage(groupJid, { image: fotoBuf, caption: `📸 Foto de perfil actual de ${mentionTag}`, mentions: [target] }, { quoted: msg });
    }
    await editar(L.join('\n'));
  },
};
