const U = require('../lib/utils');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const RW = require('../lib/runware-img');
const { deepseekPrompt } = require('../lib/deepseek');
const NAI = require('../lib/novelai-img');
const VO = require('../lib/viewonce-sticker');
const AlbumCollector = require('../lib/album-collector');
const VerUnaVez = require('../lib/verunavez');

// ===== DETECTOR DE REGIONES DE ROPA (para inpainting automático) =====
// DeepSeek visión devuelve las cajas aproximadas de la INDUMENTARIA; se amplan con margen
async function cajasDeRopa(imagenBuffer) {
  const jpeg = await sharp(imagenBuffer).flatten({ background: '#ffffff' }).resize({ width: 1100 }).jpeg({ quality: 90 }).toBuffer();
  const respuesta = await deepseekPrompt(
    'Mira la imagen y localiza la INDUMENTARIA/ROPA que viste el personaje (prendas del torso y piernas, también lo pegado al cuerpo como leotardos). Devuelve SOLO un JSON válido: {"cajas":[{"x1":número,"y1":número,"x2":número,"y2":número}]} en coordenadas de PÍXELES de una imagen de 1100 de ancho y su alto proporcional. Sé GENEROSO: cada prenda completa con 12% de margen extra. Ningún texto fuera del JSON.',
    'detecta la ropa', jpeg,
  );
  const limpio = String(respuesta).replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(limpio.match(/\{[\s\S]*\}/)?.[0] || '{}');
  const meta = await sharp(imagenBuffer).metadata();
  const factor = meta.width / 1100;
  return (parsed.cajas || [])
    .filter(c => c.x2 > c.x1 && c.y2 > c.y1)
    .map(c => ({ x1: c.x1 * factor * 0.94, y1: c.y1 * factor * 0.94, x2: c.x2 * factor * 1.06, y2: c.y2 * factor * 1.06 }))
    .slice(0, 6);
}

// !img: dibuja con NoobAI-XL (anime, estilo Illustrious) vía Runware.
// El texto libre va por DeepSeek para volverse tags Danbooru. Límite diario por persona.
// Con una imagen citada (o view-once, o sticker) edita esa imagen: !img traje de conejita → o !img 0.8 traje...
const ARCHIVO_USO = 'img-uso.json';
const ARCHIVO_PERSONAJES = 'img-personajes.json'; // chat → ficha del personaje (pisaaa la deducción automática)
const MAX_AL_DIA = 12;

// Álbum de referencias del personaje por chat: hasta 4 dibujos que la dueña junta para la identidad
const ALBUM_DIR = 'img-album';
const MAX_REFERENCIAS = 4;
const carpetaAlbum = chat => path.join(ALBUM_DIR, seguroChat(chat));
const seguroChat = c => String(c || 'x').replace(/[^A-Za-z0-9_-]/g, '_');
function referenciasAlbum(chat) {
  const dir = path.join(U.DATA_DIR, carpetaAlbum(chat));
  try { return fs.readdirSync(dir).filter(f => /\.(png|jpe?g)$/i.test(f)).sort().slice(0, MAX_REFERENCIAS).map(f => path.join(dir, f)); }
  catch { return []; }
}
function guardarEnAlbum(chat, buffer) {
  const dir = path.join(U.DATA_DIR, carpetaAlbum(chat));
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `ref-${Date.now()}-${Math.floor(Math.random()*1e4)}.png`;
  fs.writeFileSync(path.join(dir, nombre), buffer);
  const contador = referenciasAlbum(chat).length;
  // si se pasa de MAX, elimina las más viejas
  const lista = referenciasAlbum(chat);
  while (lista.length > MAX_REFERENCIAS) { fs.rmSync(lista[0], { force: true }); lista.shift(); }
  return contador;
}
function limpiarAlbum(chat) { return fs.rmSync(path.join(U.DATA_DIR, carpetaAlbum(chat)), { recursive: true, force: true }); }

// sets nombrados guardados: img-album/<chat>@<nombre>/
function listarAlbumes(chat) {
  try {
    const prefijo = seguroChat(chat) + '@';
    return fs.readdirSync(path.join(U.DATA_DIR, 'img-album')).filter(d => d.startsWith(prefijo)).map(d => '*' + d.slice(prefijo.length) + '*').join(', ');
  } catch { return ''; }
}

// Ficha de personaje definida por el staff: !img2 personaje <rasgos>. Cargada en caliente (sin reinicio)
function fichaPersonaje(chat) {
  return U.loadJSON(ARCHIVO_PERSONAJES, {})[chat] || '';
}
function definirPersonaje(chat, ficha) {
  const todos = U.loadJSON(ARCHIVO_PERSONAJES, {});
  if (ficha) todos[chat] = ficha; else delete todos[chat];
  U.saveJSON(ARCHIVO_PERSONAJES, todos);
}
const TTL_ULTIMA = 30 * 60 * 1000; // la última imagen vale media hora para seguir editándola sin citarla

// Última imagen generada por chat y persona, para que «!img2 hazla desnuda» sin citar siga siendo sobre ELLA
const ultimas = new Map(); // `${groupJid}:${numero}` → { buffer, ts }
function recordarUltima(clave, buffer) { ultimas.set(clave, { buffer, ts: Date.now() }); }
function ultimaRecordada(clave) {
  const u = ultimas.get(clave);
  if (!u) return null;
  if (Date.now() - u.ts > TTL_ULTIMA) { ultimas.delete(clave); return null; }
  return u.buffer;
}
const diaHoy = () => new Date().toISOString().slice(0, 10);
const numeroDe = jid => String(jid || '').split(':')[0].split('@')[0];

function usadosDelDia(estados, numero) {
  return estados[diaHoy()]?.[numero] || 0;
}

function contar(estados, numero, suma) {
  const d = diaHoy();
  estados[d] = estados[d] || {};
  estados[d][numero] = (estados[d][numero] || 0) + suma;
  for (const k of Object.keys(estados)) if (k !== d) delete estados[k]; // solo vive el día de hoy
  U.saveJSON(ARCHIVO_USO, estados);
}

const USO = `🎨 *!img <descripción>* — dibujo lo que me pidas (estilo anime).
Ejemplo: _!img chica de pelo rosa con suéter oversized en un café_
Responde a una imagen (o sticker, o foto de una sola vista) y te la *edito*: _!img traje de conejita_
Con *!img 0.8* delante ajustas cuánto cambia (0.1 casi igual, 1 redibujo total).
Máximo ${MAX_AL_DIA} al día.`;

// El buffer del citado: imagen normal, sticker o view-once (por la caché del !view)
async function citadoEditable(msg, groupJid, senderJid) {
  const chat = groupJid || senderJid || msg.key?.remoteJid;
  const vo = await VO.citado(msg, chat, { incluirAudio: false });
  if (vo?.buffer) return vo.buffer;
  const q = U.getQuotedMedia(msg);
  if (!q || !['image', 'sticker'].includes(q.type)) return null;
  if (q.buffer) return q.buffer;
  try { return await RW.descargar(q.media, q.type === 'sticker' ? 'sticker' : 'image'); }
  catch { return null; }
}

// Generación guiada por el álbum (solo NovelAI soporta varias referencias; si falla, sin refs)
async function dibujarConReferencias(prompt, buffers) {
  // anti-infantilismo SIEMPRE: la ficha no incluye cuerpo/edad adulta por accidente
  const protege = s => {
    const limpio = String(s).replace(/\bchibi proportions\b/gi, 'mature proportions')
      .replace(/\bsmall body\b/gi, 'adult body');
    // sin '1girl' al frente ⇒ anclarlo (sin duplicar)
    return /^1girl/.test(limpio) ? limpio : '1girl, mature female, ' + limpio;
  };
  try { return await NAI.generar(protege(prompt), { referencias: buffers, negativo: NAI.NEGATIVO_ADULTO, fuerzaReferencia: 0.85 }); }
  catch (e) { console.error('[IMG-REFS]', e.message); return NAI.generar(protege(prompt), { negativo: NAI.NEGATIVO_ADULTO }); }
}

// Dibuja con NovelAI V4.5 (calidad máxima) y si falla, cae a Runware NoobAI
async function dibujar(prompt, citado, fuerza, semilla) {
  const errores = [];
  for (const motor of [NAI.TIENE_CLAVE() && NAI, RW.TIENE_CLAVE() && RW].filter(Boolean)) {
    try {
      return citado ? await motor.editar(prompt, citado, { fuerza }) : await motor.generar(prompt, { semilla });
    } catch (e) { errores.push(`${motor === NAI ? 'NovelAI' : 'Runware'}: ${e.message}`); }
  }
  throw new Error(errores.join(' | ') || 'ningún motor disponible');
}

module.exports = {
  name: 'img2',
  aliases: ['dibuja', 'dibujar', 'dibujo'],
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, isOwner, args, reply }) => {
    if (!NAI.TIENE_CLAVE() && !RW.TIENE_CLAVE()) return reply({ text: '⚙️ Estoy sin llaves de dibujo (NOVELAI_TOKEN / RUNWARE_API_KEY). Avisa a la dueña.' });

    let fuerza = null, descripcion = (args || []).join(' ').trim();

    // !img2 personaje <rasgos> — enseña al bot cómo es el personaje del chat (vale para siempre, pisaa la deducción automática)
    if (/^personaje\b/i.test(descripcion)) {
      const fichaNueva = descripcion.replace(/^personaje\s*/i, '').trim();
      if (!fichaNueva) return reply({ text: `🎀 Ficha actual del personaje:
${fichaPersonaje(groupJid) || '(todavía no definida; la deduzco de la imagen citada)'}` });
      if (!isOwner && !U.esTester(senderJid, msg.key?.participantAlt)) return reply({ text: '🔒 Solo el staff puede definir al personaje.' });
      const tags = await RW.aTags(`Etiquetas Danbooru INVARIANTES de un personaje descrito así: ${fichaNueva}. Solo cabello (color, LONGITUD EXACTA como very long hair/medium hair/short hair, textura straight hair/wavy hair/curly hair, peinado), ojos, piel y rasgos distintivos (animal ears, cicatrices...). Sin ropa, pose ni fondo. Máximo 12 etiquetas, una línea.`);
      definirPersonaje(groupJid, tags);
      return reply({ text: `🎀 Personaje del grupo fijado:
${tags}
Todas las generaciones y ediciones respetan estos rasgos.` });
    }

    // !img2 album save <nombre> (respondiendo a una imagen o a un mensaje de álbum nativo): guarda el set con nombre
    if (/^album save\b/i.test(descripcion) || /^albums?\s+save/i.test(descripcion)) {
      const nombre = (descripcion.replace(/^album\s+save\s*/i, '').trim() || '').toLowerCase();
      if (!nombre || !/^[a-z0-9_-]{1,20}$/.test(nombre)) return reply({ text: 'Uso: responde a una imagen (o a un álbum) y manda *!img2 album save kenia*' });
      // fuente: citado de álbum nativo (todas), o la imagen citada, o el buffer pendiente
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      const buferes = [];
      const idPadre = ctx?.stanzaId && AlbumCollector.claveAlbum({ message: ctx.quotedMessage || {} });
      if (idPadre) {
        const delAlbum = await AlbumCollector.esperar(idPadre).then(r => r || []).catch(() => []);
        buferes.push(...delAlbum);
      }
      const enAlbun = referenciasAlbum(groupJid).length;
      if (!buferes.length) {
        // sin cita: congela las referencias ACTIVAS tal como están (el flujo natural: add... add → save nombre)
        if (!enAlbun) return reply({ text: '⏳ No tengo referencias activas ni imagen citada. Primero *album add*, después *album save <nombre>* (ya sin citar nada).' });
      } else {
        // con cita: esas ENTRAN al álbum y luego congelo
        for (const b of buferes) guardarEnAlbum(groupJid, b);
      }
      // congela NOMBRADO: copia las referencias actuales a un set
      const dirNombrado = path.join(U.DATA_DIR, carpetaAlbum(groupJid) + '@' + nombre);
      fs.rmSync(dirNombrado, { recursive: true, force: true }); fs.mkdirSync(dirNombrado, { recursive: true });
      for (const f of referenciasAlbum(groupJid)) fs.copyFileSync(f, path.join(dirNombrado, path.basename(f)));
      return reply({ text: `💾 Album *${nombre}* guardado con ${referenciasAlbum(groupJid).length} referencia(s)${enAlbun ? ' (las activas)' : '' }. Úsalo con *!img2 album use ${nombre}*.` });
    }
    // !img2 album use <nombre>: activa ese set como referencias vivas
    if (/^album use\b/i.test(descripcion)) {
      const nombre = (descripcion.replace(/^album\s+use\s*/i, '').trim() || '').toLowerCase();
      const origen = path.join(U.DATA_DIR, carpetaAlbum(groupJid) + '@' + nombre);
      if (!nombre || !fs.existsSync(origen)) return reply({ text: `No conozco el album *${nombre}*. Guardados: ${listarAlbumes(groupJid) || '(ninguno)'}` });
      limpiarAlbum(groupJid);
      fs.mkdirSync(path.join(U.DATA_DIR, carpetaAlbum(groupJid)), { recursive: true });
      for (const f of fs.readdirSync(origen)) fs.copyFileSync(path.join(origen, f), path.join(U.DATA_DIR, carpetaAlbum(groupJid), f));
      return reply({ text: `📂 Album *${nombre}* activo: ${referenciasAlbum(groupJid).length} referencia(s) en juego.` });
    }
    // !img2 album delete <nombre>: borra un set guardado
    if (/^album delete\b/i.test(descripcion) || /^album del\b/i.test(descripcion)) {
      const nombre = (descripcion.replace(/^album\s+(?:delete|del)\s*/i, '').trim() || '').toLowerCase();
      const dirNombrado = path.join(U.DATA_DIR, carpetaAlbum(groupJid) + '@' + nombre);
      if (!nombre || !fs.existsSync(dirNombrado)) return reply({ text: `No existe el album *${nombre}*. Guardados: ${listarAlbumes(groupJid) || '(ninguno)'}` });
      fs.rmSync(dirNombrado, { recursive: true, force: true });
      return reply({ text: `🗑️ Album *${nombre}* eliminado.` });
    }

    // !img2 album add|limpiar — colección de dibujos del personaje (hasta 4 referencias)
    if (/^album\b/i.test(descripcion)) {
      const sub = (descripcion.replace(/^album\s*/i, '').split(/\s+/)[0] || '').toLowerCase();
      if (sub === 'limpiar') { limpiarAlbum(groupJid); return reply({ text: '🗑️ Álbum vaciado.' }); }
      if (sub === 'quitar' || sub === 'remove') {
        const refs = referenciasAlbum(groupJid);
        if (!refs.length) return reply({ text: '📚 El álbum ya está vacío.' });
        const nro = parseInt(descripcion.replace(/^album\s+quitar\s*/i, ''), 10);
        if (!nro || !refs[nro - 1]) return reply({ text: '¿Cuál quito? Así están:\n' + refs.map((f, i) => `*${i + 1}* — \`${path.basename(f)}\``).join('\n') + '\nUsa: *!img2 album quitar 2* (por ejemplo)' });
        fs.rmSync(refs[nro - 1], { force: true });
        return reply({ text: `🗑️ Quitada la nº ${nro}. Quedan ${referenciasAlbum(groupJid).length} en el álbum.` });
      }
      if (sub === 'add' || sub === 'agregar') {
        // ¿lo citado es parte de un álbum nativo de WhatsApp? ⇒ agárralo ENTERO
        const ctx = msg.message?.extendedTextMessage?.contextInfo;
        const idAlbum = ctx?.stanzaId && AlbumCollector.claveAlbum({ message: ctx.quotedMessage || {} });
        if (idAlbum) {
          const buferes = await AlbumCollector.esperar(idAlbum).then(r => r || []).catch(() => []);
          if (buferes.length) {
            for (const b of buferes) guardarEnAlbum(groupJid, b);
            return reply({ text: `📚 Álbum completo guardado: ${buferes.length} referencias en el álbum (ahora ${referenciasAlbum(groupJid).length}/${MAX_REFERENCIAS}).` });
          }
          return reply({ text: '⏳ Esa foto venía en un álbum todavía al aire: espera unos segundos a que lleguen todas y vuelve a mandar el comando.' });
        }
        const buffer = await citadoEditable(msg, groupJid, senderJid);
        if (!buffer) return reply({ text: 'Responde con *!img2 album add* a un dibujo del personaje (o a una foto de un álbum, y lo tomo entero).' });
        const total = guardarEnAlbum(groupJid, buffer);
        return reply({ text: `📚 Referencia guardada (${total}/${MAX_REFERENCIAS}). Con 3 o 4 distintas (poses/ángulos) la identidad sale mucha mejor.` });
      }
      const refs = referenciasAlbum(groupJid);
      const guardados = listarAlbumes(groupJid);
      return reply({ text: refs.length
        ? `📚 Álbum activo: ${refs.length} referencia(s):\n${refs.map((f, i) => `*${i + 1}* — \`${path.basename(f)}\``).join('\n')}${guardados ? `\n\n💾 Guardados: ${guardados}` : ''}\n\n*album add* agrega (máx ${MAX_REFERENCIAS}), *album quitar 2* saca una, *album limpiar* vacía.`
        : `📚 Álbum vacío.${guardados ? ` Guardados: ${guardados} (cárgalo con *album use <nombre>*)` : ' Responde a un dibujo del personaje con *!img2 album add* para empezar.'}` });
    }

    const mFuerza = /^([0-9](?:\.\d+)?)\s+/.exec(descripcion);
    if (mFuerza) { fuerza = Math.min(1, Math.max(0.1, Number(mFuerza[1]))); descripcion = descripcion.slice(mFuerza[0].length); }

    const citadoDirecto = await citadoEditable(msg, groupJid, senderJid);
    const citado = citadoDirecto || ultimaRecordada(`${groupJid}:${numeroDe(senderJid)}`);
    const estabaCita = !!citadoDirecto;
    if (citado && !descripcion) return reply({ text: `Quise editar la imagen pero no me dijiste el cambio.\n${USO}` });
    if (!descripcion) return reply({ text: USO });

    const estados = U.loadJSON(ARCHIVO_USO, {});
    const numero = numeroDe(senderJid);
    // El staff (dueña, owners/VIP y testers) dibuja sin límite
    if (!isOwner && !U.esTester(senderJid, msg.key?.participantAlt) && usadosDelDia(estados, numero) >= MAX_AL_DIA) {
      return reply({ text: `🎉 Llegaste a los ${MAX_AL_DIA} dibujos de hoy. Mañana tienes más.` });
    }

    await sock.sendPresenceUpdate('composing', groupJid).catch(() => {});
    try {
      let tags;
      if (citado) {
        // Ficha de identidad: primero la del chat (palabra de la casa); si no hay, la deduzco de la imagen
        let ficha = fichaPersonaje(groupJid);
        try {
          if (!ficha) ficha = (await deepseekPrompt(`Describir personaje dibujado: mira la imagen y devuelve SOLO etiquetas Danbooru (en inglés, minúsculas, separadas por coma) de los rasgos INVARIANTES del personaje: color y peinado de cabello, color de ojos, tono de piel, complexión, rasgos distintivos (mecónio, cuernos, pecas, cicatrices, orejas...). NO menciones ropa, pose, expresión ni fondo. Máximo 12 etiquetas.`,
            'mira y devuélvelas', await sharp(citado).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer())).slice(0, 300);
        } catch (e) { console.error('[IMG-FICHA]', e.message); }
        // Nunca términos de edad en un prompt que puede traer desnudez: se normaliza a rasgos seguros
        ficha = ficha.replace(/\b(child|children|kid|kids|loli|young girl|young boy|minor|toddler|small child|preteen|pre-teen|underage)\b/gi, 'young adult').replace(/,\s*,/g, ', ');
        // edita: solo los tags del cambio; DeepSeek también decide CUÁNTO cambiar según la magnitud del pedido
        const bruto = await RW.aTags(`Cambio pedido sobre la imagen: ${descripcion}.
Devuelve SOLO: etiquetas Danbooru del CAMBIO (ropa o desnudez, pose, ángulo, expresión, fondo), sin repetir el resto, manteniendo el MISMO personaje; y al final, en una línea propia, [FUERZA:número] indicando cuánto debe cambiar la imagen según la magnitud del pedido (la escala corre ALTA, el motor casi no suelta la composición por debajo de 0.9):
- 0.35: solo un accesorio, color o expresión leve
- 0.75: cambio de ropa sin tocar pose, o un objeto de fondo
- 0.98: cambio de pose, desnudez parcial o amplia, otro ángulo, escena diferente — TODO lo que involucre cuerpo o indumentaria amplia
- 0.99: redibujo casi completo conservando apenas al personaje`
        );
        const mMagnitud = /\[FUERZA:([0-9.]+)\]/.exec(bruto);
        if (!fuerza) fuerza = mMagnitud ? Math.min(0.99, Math.max(0.2, Number(mMagnitud[1]))) : 0.9;
        tags = ((ficha ? ficha + ', ' : '') + bruto).replace(/\s*\[FUERZA:[0-9.]+\]\s*/g, ' ').trim().slice(0, 380);
      } else {
        tags = await RW.aTags(descripcion);
      }
      const prompt = `${tags}, ${RW.CLAVE_CALIDAD}`;
      // Con álbum de referencias se genera libre guiado por ellas (identidad máxima, pose libre).
      // Anti-infantilismo SIEMPRE: cuerpo adulto anclado aunque el pedido no lo diga
      const refs = referenciasAlbum(groupJid);
      const adulto = /^(1girl|mature)/.test(tags) ? tags : '1girl, mature female, ' + tags;
      // EDICIÓN: img2img completo (técnica 3, la elegida en la comparativa: sin cuadros)
      // con el CABELLO BLOQUEADO en el prompt: es el rasgo que el modelo más cambia por su cuenta
      let r = null;
      const seguroCabello = ', same exact hairstyle, hair volume preserved';
      const vetoCabello = ', short hair, different hairstyle, haircut';
      if (refs.length) {
        // PRECISE REFERENCE: el álbum (incluso de 1) ancla al PERSONAJE — fidelidad web-style
        r = await dibujarConReferencias(adulto, refs.map(f => fs.readFileSync(f)));
      } else if (citado) {
        // Lección del barrido (20+ pruebas): desnudez real SOLO a ≥0.95; el estilo se defiende con
        // flat/lineart LÍDERES + vetados painterly/3d (lo contrario del feathering clásico)
        const estiloLider = 'flat coloring, thick lineart, cel shading, cartoon style, ';
        const vetoEstilo = ', painterly, soft shading, glossy, 3d, realistic skin texture, gradient skin';
        const pedido = adulto.startsWith('1girl') ? estiloLider + adulto : estiloLider + adulto;
        r = await NAI.editar(pedido + seguroCabello, citado, { fuerza: fuerza ?? 0.95, negativo: (NAI.NEGATIVO_ADULTO + ', child, loli' + vetoCabello + vetoEstilo) })
          .catch(async e => { console.error('[IMG-EDIT-NAI]', e.message.slice(0, 80)); return dibujar(`${pedido}${seguroCabello}, ${RW.CLAVE_CALIDAD}`, citado, fuerza ?? 0.9); });
      } else {
        r = await dibujar(`${adulto}, ${RW.CLAVE_CALIDAD}`, null, fuerza);
      }
      if (citado) recordarUltima(`${groupJid}:${numeroDe(senderJid)}`, r.buffer);
      contar(estados, numero, 1);
      const motor = r.motor === 'novelai' ? '🧩 NovelAI' : '⚡ Runware';
      const costo = r.precioCreditos != null ? ` · 💳 ${Number(r.precioCreditos).toFixed(3)}` : '';
      const tramite = estabaCita ? '🖌️ Editada' : '🖌️ Siguiendo con la anterior';
      const pie = citado ? `${tramite} (${(fuerza ?? 0.95).toFixed(2)}) · ${motor}${costo}\n${tags}` : `🎨 ${motor}${costo}\n${tags}`;
      return reply({ image: r.buffer, caption: pie });
    } catch (e) {
      console.error('[IMG]', e.message);
      const sinCredito = /sin créditos/.test(e.message);
      return reply({ text: sinCredito
        ? '💸 Me quedé sin créditos de dibujo. Que la dueña recargue en my.runware.ai/wallet.'
        : `❌ No pude dibujarlo: ${String(e.message).slice(0, 120)}` });
    }
  },
};
