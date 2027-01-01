const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const ff = require('../lib/ffmpeg');
const Jam = require('../lib/jammable');
const { aOgg } = require('../lib/voz-fish');
const U = require('../lib/utils');

const MAX_SEGUNDOS = 240; // cada minuto cuesta dinero
const MAX_BYTES = 60 * 1024 * 1024;
const A_LA_VEZ = 3;
const PRECIO_MINUTO = 0.05;
let enCurso = 0;

const AYUDA = [
  '🎤 *Cambiar la voz de un audio o canción*',
  'Responde a un audio o video con *!jam <personaje>*',
  '',
  '*!jam goku mujer* si la canción la canta una mujer, u *hombre* si la canta un hombre: ajusto la voz al personaje',
  '*!jam miku +5* sube el tono (de -24 a +24)',
  '*!jam list* muestra las voces listas para usar',
  '*!jam voces miku* busca más voces',
  '*!jam saldo* dice cuánto queda',
  '',
  `Cuesta unos $${PRECIO_MINUTO} por minuto. Máximo ${MAX_SEGUNDOS / 60} minutos: lo demás se corta.`,
].join('\n');
const SIN_CLAVE = '🔑 Falta la clave de Jammable.\n1️⃣ Créala en https://www.jammable.com/developers/dashboard\n2️⃣ La dueña principal me la manda *por privado*: *!jam clave jmb_live_...*';

function lista() {
  const voces = Jam.fijas(), filas = pclub => voces.filter(v => v.pclub === pclub).map(v => `• *!jam ${v.nombre}*`).join('\n');
  return `🎤 *Voces de !jam* (${voces.length})\nResponde a un audio o video con una de estas:\n\n🌸 *The P-Club*\n${filas(true)}\n\n🎭 *Otros personajes*\n${filas(false)}\n\n🔎 ¿Buscas otra? *!jam voces <nombre>*`;
}

async function descargar({ type, media }) {
  const partes = [];
  let total = 0;
  for await (const p of await downloadContentFromMessage(media, type)) {
    total += p.length;
    if (total > MAX_BYTES) throw new Jam.ErrorJam('ese archivo es demasiado grande');
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function aMp3(datos, tipo) {
  if (!datos.length) throw new Jam.ErrorJam('WhatsApp no me dejó descargar ese archivo. Reenvíalo y responde al nuevo');
  const base = path.join(U.TMP_DIR, `jam-${randomBytes(6).toString('hex')}`);
  try {
    fs.writeFileSync(`${base}.in`, datos);
    await ff.runFFmpeg(['-i', `${base}.in`, '-t', String(MAX_SEGUNDOS), '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', `${base}.mp3`], '-');
    return fs.readFileSync(`${base}.mp3`);
  } catch (e) {
    console.error('[JAM] ffmpeg:', tipo, `${datos.length} bytes`, datos.subarray(0, 12).toString('hex'), e.message);
    if (/matches no streams|for option 'map'/i.test(e.message)) throw new Jam.ErrorJam(`ese ${tipo === 'video' ? 'video' : 'archivo'} no tiene sonido`);
    throw new Jam.ErrorJam('no pude leer el audio de ese archivo. Reenvíalo y responde al nuevo');
  }
  finally { for (const x of ['in', 'mp3']) fs.rmSync(`${base}.${x}`, { force: true }); }
}

async function ponerClave({ sock, msg, groupJid, senderJid, senderPn, args, responder }) {
  if (!U.esPrincipalVerdadera(senderJid, senderPn) || !U.esPrincipalReal(senderJid, senderPn)) return responder('🔒 Solo la dueña principal puede poner la clave.');
  if (groupJid.endsWith('@g.us')) return responder(args[1] ? '⚠️ La clave va por privado. *Borra ese mensaje para todos* y crea otra clave en Jammable: aquí la pudo ver cualquiera.' : '🔒 Mándame la clave por privado.');
  if (!/^jmb_[\w-]{10,200}$/.test(args[1] || '')) return responder(SIN_CLAVE);
  const saldo = await Jam.saldo(args[1]); // si no vale, falla aquí y no se guarda
  Jam.guardarClave(args[1]);
  return responder(`✅ Clave guardada. Saldo: $${saldo.toFixed(2)}.\n🧹 Ya puedes borrar tu mensaje con la clave.`);
}

module.exports = {
  name: 'jam',
  aliases: ['jammable'],
  privado: true, // para poner la clave
  ownersSiempre: true, // también en el subbot, sin estar en su lista
  segundoPlano: true,
  descargar, // las pruebas lo cambian
  run: async ctx => {
    const { sock, msg, groupJid, senderJid, senderPn, args, reply, subbot, abierto } = ctx;
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    // Lo escrito desde el propio número del subbot cuenta como de la dueña
    const esOwner = U.esDuenaPrincipal(senderJid, senderPn) || !!(subbot && msg.key?.fromMe);
    if (!abierto && !esOwner) return responder('🔒 *!jam* gasta saldo, así que solo lo usan la dueña y los owners.');
    const orden = (args[0] || '').toLowerCase();
    let mio = false;
    try {
      if (orden === 'clave' && subbot) return responder('🔒 La clave se pone por privado con el bot principal. Si la mandaste aquí, borra ese mensaje.');
      if (orden === 'clave') return await ponerClave({ ...ctx, responder });
      if (!orden) return responder(Jam.clave() ? AYUDA : SIN_CLAVE);
      if (['list', 'lista'].includes(orden) || (orden === 'voces' && !args[1])) return responder(lista());
      if (!Jam.clave()) return responder(SIN_CLAVE);
      if (orden === 'saldo') return responder(`💵 Saldo de Jammable: *$${(await Jam.saldo()).toFixed(2)}*`);
      if (orden === 'voces') {
        const busca = args.slice(1).join(' ');
        const voces = await Jam.buscar(busca);
        if (!voces.length) return responder(`🔎 No encontré voces de "${busca}".`);
        return responder(`🔎 *Voces de "${busca}"*, de más a menos usadas:\n\n${voces.map(v => `• ${v.name}\n  *!jam ${v.url_param}*`).join('\n')}`);
      }

      const resto = [...args];
      let tono = resto.length > 1 && /^[+-]\d{1,2}$/.test(resto.at(-1)) ? Number(resto.pop()) : undefined;
      if (Math.abs(tono) > 24) return responder('⚠️ El tono va de -24 a +24.');
      const canta = resto.length > 1 && /^(mujer|hombre)$/i.test(resto.at(-1)) ? resto.pop().toLowerCase() : null; // quién canta la original
      const citado = U.getQuotedMedia(msg);
      const sirve = citado && (['audio', 'video'].includes(citado.type) || (citado.type === 'document' && /^(audio|video)\//.test(citado.media.mimetype || '')));
      if (!sirve) return responder('🎧 Responde a un audio o video con *!jam <personaje>*.');
      if (!ff.FFMPEG) return responder('❌ ffmpeg no está instalado en el servidor.');
      if (enCurso >= A_LA_VEZ) return responder(`⏳ Ya hay ${A_LA_VEZ} audios convirtiéndose. Espera a que termine alguno.`);
      enCurso++; mio = true;

      const nombre = resto.join(' ');
      const voz = await Jam.elegirVoz(nombre);
      if (!voz) return responder(`🔎 No encontré ninguna voz de "${nombre}" en Jammable. Prueba con *!jam voces <otro nombre>*.`);
      if (canta) {
        const octava = Jam.octava(voz, canta);
        if (octava === null) return responder(`🤔 No sé si la voz de *${voz.name}* es de hombre o de mujer. Ponle el tono tú: *+12* si canta un hombre y la voz es de mujer, o *-12* al revés.`);
        if (octava) tono = Math.max(-24, Math.min(24, octava + (tono || 0)));
      }
      const mp3 = await aMp3(await module.exports.descargar(citado), citado.type);
      const corta = Number(citado.media.seconds) > MAX_SEGUNDOS ? ` Es largo, así que uso los primeros ${MAX_SEGUNDOS / 60} minutos.` : '';
      await responder(`🎤 Poniendo la voz de *${voz.name}*. Puede tardar unos minutos…${canta && tono ? ` Canta ${canta === 'mujer' ? 'una mujer' : 'un hombre'}, así que ${tono < 0 ? 'bajo' : 'subo'} la voz.` : ''}${corta}`);
      const hecho = await Jam.convertir(mp3, voz, { tono });
      // Una nota de voz vuelve como nota de voz; una canción, como audio normal para no perder calidad
      const contenido = citado.media.ptt
        ? { audio: await aOgg([], stdin => { stdin.end(hecho); }), mimetype: 'audio/ogg; codecs=opus', ptt: true }
        : { audio: hecho, mimetype: 'audio/mpeg' };
      await sock.sendMessage(groupJid, contenido, { quoted: msg });
    } catch (e) {
      console.error('[JAM]', e.message);
      return responder(`❌ No se pudo: ${e instanceof Jam.ErrorJam ? e.message : 'algo falló en el bot'}.`);
    } finally { if (mio) enCurso--; }
  },
};
