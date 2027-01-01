// !jam2 — covers con la suscripción web de Jammable (ilimitada) en vez del API de pago.
// Principal: sesión web + API interna (lib/jamweb/cliente.js). Si falla, recurre al API
// oficial de pago (lib/jammable.js) avisando que cobra por minuto.
//  !jam2 login     → enlace de escritorio remoto para iniciar sesión y calibrar
//  !jam2 estado    → usuario, plan y salud de la sesión web
//  !jam2 logout    → borra la sesión guardada
//  !jam2 <voz>     → (respondiendo a un audio/vídeo) cover con la voz de la web
//                    si es un vídeo, vuelve el vídeo con la voz cambiada; con «audio» al final, solo el sonido
//  !jam2 <voz> + <voz> → dueto, trío… hasta 6 voces
const path = require('path');
const fs = require('fs');
const { randomBytes } = require('crypto');
const ff = require('../lib/ffmpeg');
const U = require('../lib/utils');
const Cliente = require('../lib/jamweb/cliente');
const Login = require('../lib/jamweb/login');
const Tokens = require('../lib/jamweb/tokens');
const JamApi = require('../lib/jammable');

const MAX_SEGUNDOS = 240;
const MAX_BYTES = 60 * 1024 * 1024;
const A_LA_VEZ = 2;
const MAX_VOCES = 6; // tope de la web por canción
let enCurso = 0;

const AYUDA = [
  '🕸️ *!jam2 — covers con tu suscripción de Jammable (web)*',
  'Responde a un audio o video con *!jam2 <voz>* (ej. !jam2 saori)',
  '🎬 Si es un video, te lo devuelvo con la voz cambiada. Si solo quieres el sonido, añade *audio*: *!jam2 saori audio*',
  'Igual que !jam, pero usa tu plan ilimitado de la web en vez del API de pago.',
  'Si la web falla, intenta por el API de pago (avisará que gasta saldo).',
  '',
  'El tono va a mano con *+N/-N* (ej. *!jam2 miku +5*, de -24 a +24).',
  'O automático con el género del cantante original: *!jam2 saori hombre* (canta un hombre → sube la octava si la voz es de mujer) o *mujer* (al revés). Si no conozco el género de la voz, sale tal cual.',
  '',
  '👯 Dueto, trío o más (hasta 6 voces): *!jam2 saori + goku + vanny*. Jammable reparte quién canta cada parte.',
  'Cada voz puede llevar su tono: *!jam2 saori +12 + goku -12*; y *hombre* o *mujer* al final vale para todas.',
  '',
  '*!jam2 login* configura la sesión (se hace una sola vez, solo dueña)',
  '*!jam2 estado* · *!jam2 logout* (solo dueña)',
].join('\n');

async function descargar({ type, media }) {
  const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
  const partes = [];
  let total = 0;
  for await (const p of await downloadContentFromMessage(media, type)) {
    total += p.length;
    if (total > MAX_BYTES) throw new Error('ese archivo es demasiado grande');
    partes.push(p);
  }
  return Buffer.concat(partes);
}

async function aMp3(datos, tipo) {
  if (!datos.length) throw new Error('WhatsApp no me dejó descargar ese archivo. Reenvíalo y responde al nuevo');
  const base = path.join(U.TMP_DIR, `jam2-${randomBytes(6).toString('hex')}`);
  try {
    fs.writeFileSync(`${base}.in`, datos);
    await ff.runFFmpeg(['-i', `${base}.in`, '-t', String(MAX_SEGUNDOS), '-map', '0:a:0',
      ...(tipo === 'video' ? ['-af', 'aresample=async=1:first_pts=0'] : []), // si el sonido empieza tarde o se corta, que conserve su sitio en el video
      '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', `${base}.mp3`], '-');
    return fs.readFileSync(`${base}.mp3`);
  } catch (e) {
    if (/matches no streams|for option 'map'/i.test(e.message)) throw new Error(`ese ${tipo === 'video' ? 'video' : 'archivo'} no tiene sonido`);
    throw new Error('no pude leer el audio de ese archivo. Reenvíalo y responde al nuevo');
  } finally {
    for (const x of ['in', 'mp3']) fs.rmSync(`${base}.${x}`, { force: true });
  }
}

// El mismo video con otro sonido. La imagen no se toca, salvo en archivos sueltos, que pueden venir en un formato que WhatsApp no reproduce.
async function ponerAudio(video, audio, recodificar) {
  const base = path.join(U.TMP_DIR, `jam2-${randomBytes(6).toString('hex')}`);
  try {
    fs.writeFileSync(`${base}.in`, video);
    fs.writeFileSync(`${base}.mp3`, audio);
    const imagen = recodificar ? ['-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p'] : ['-c:v', 'copy'];
    // apad + shortest: dura lo que el video, aunque el cover salga un poco más corto o más largo
    await ff.runFFmpeg(['-i', `${base}.in`, '-i', `${base}.mp3`, '-t', String(MAX_SEGUNDOS), '-map', '0:v:0', '-map', '1:a:0', ...imagen, '-af', 'apad', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', '-f', 'mp4', `${base}.mp4`], '-', { prioridadBaja: true });
    return fs.readFileSync(`${base}.mp4`);
  } finally {
    for (const x of ['in', 'mp3', 'mp4']) fs.rmSync(`${base}.${x}`, { force: true });
  }
}

// Audio, video o nota de video a la que se responde: { type, media, esVideo, redondo }, o null
function citadoDe(msg) {
  const redondo = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.ptvMessage;
  const c = redondo ? { type: 'video', media: redondo } : U.getQuotedMedia(msg);
  if (!c || !(['audio', 'video'].includes(c.type) || (c.type === 'document' && /^(audio|video)\//.test(c.media.mimetype || '')))) return null;
  return { ...c, redondo: !!redondo, esVideo: c.type === 'video' || (c.type === 'document' && /^video\//.test(c.media.mimetype)) };
}

const MSG_LOGIN = `🔑 Falta iniciar sesión en la web de Jammable.\n1️⃣ Escribe *!jam2 login*\n2️⃣ Te mando un enlace de escritorio remoto\n3️⃣ Entras a tu cuenta ahí (contraseña a salvo: nunca pasa por mí)\n4️⃣ Haces un cover de prueba para que aprenda el flujo exacto`;

// "saori +12 + goku y vanny hombre" → { voces: [{ nombre, tono }], canta }. Un + pegado a un número es tono; suelto, otra voz.
function leerPedido(args) {
  const texto = args.join(' ');
  const trozos = texto.split(/\s*[,&]\s*|\s*\+(?!\d)\s*|\s+y\s+/i).map(t => t.trim()).filter(Boolean);
  let canta = null; // quién canta la original
  const voces = trozos.map((trozo, i) => {
    const p = trozo.split(/\s+/);
    const tono = p.length > 1 && /^[+-]\d{1,2}$/.test(p.at(-1)) ? Number(p.pop()) : 0;
    if (i === trozos.length - 1 && p.length > 1 && /^(mujer|hombre)$/i.test(p.at(-1))) canta = p.pop().toLowerCase();
    return { nombre: p.join(' '), tono };
  });
  return { voces, canta };
}

module.exports = {
  leerPedido,
  name: 'jam2',
  aliases: ['jammable2'],
  public: true, // cualquiera puede pedir un cover en los grupos
  subbotPublic: true,
  enPrivado: true, // y la dueña también puede usarlo en el privado (para login/estado)
  ownersSiempre: true, // también en el subbot, sin estar en su lista
  segundoPlano: true,
  descargar, // por si las pruebas lo cambian
  run: async ctx => {
    const { sock, msg, groupJid, senderJid, senderPn, args, reply, subbot } = ctx;
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    const orden = (args[0] || '').toLowerCase();
    const esDuena = U.esPrincipalReal(senderJid, senderPn);

    // El enlace de inicio de sesión no debe salir en un chat del subbot, que puede leer otra persona
    if (subbot && ['login', 'logout', 'estado'].includes(orden)) return responder('🔒 La sesión de Jammable se gestiona con el bot principal.');

    // Gestión de la sesión: solo la dueña (los demás solo hacen covers)
    if (['login', 'logout', 'estado'].includes(orden) && !esDuena) {
      return responder('🔒 La gestión de la sesión de Jammable es solo de la dueña. Tú usa *!jam2 <voz>* respondiendo a un audio. 😉');
    }

    if (orden === 'logout') {
      const habia = Tokens.haySesion();
      fs.rmSync(Tokens.ARCHIVO, { force: true });
      return responder(habia ? '🧹 Sesión web borrada.' : 'No había sesión guardada.');
    }

    if (orden === 'login') {
      try {
        const s = await Login.iniciar({ calibrar: true });
        const extra = s.yaAbierta ? '\n(Usa el enlace de antes, sigue abierto)' : '';
        await responder(`🖥️ Abrí un Chrome en el servidor:\n${s.url}\n\nAhí entra a *jammable.com* e inicia sesión. Después haz *un cover de prueba* (voz + audio corto + Create): así el bot aprende tu cuenta${extra}\n\n🕒 Se cierra solo al rato. Nadie más puede entrar: el enlace lleva una clave nueva cada vez.`);
        const r = await s.listo;
        await responder(r.token && r.usuario
          ? '✅ ¡Sesión web capturada y cuenta reconocida! Ya puedes usar *!jam2 <voz>* respondiendo a un audio.'
          : `⚠️ Cerré el escritorio ${r.token ? 'con token' : 'sin capturar sesión'}. ${r.token ? 'Haz login y un cover de prueba para calibrar.' : 'Inténtalo otra vez con *!jam2 login*.'}`);
      } catch (e) {
        return responder(`❌ No pude abrir el escritorio: ${e.message}`);
      }
      return;
    }

    if (orden === 'estado') {
      if (!Cliente.haySesion()) return responder(MSG_LOGIN);
      try {
        const u = await Cliente.estadoSesion();
        const ilimitado = Cliente.planCubre(u);
        return responder(`🕸️ Sesión web de Jammable: *${u?.username || u?.email || 'activa'}*\nPlan: ${ilimitado ? '✅ cubierto por suscripción' : '⚠️ parece sin plan (hará vía API de pago)'}\nToken: renovado automáticamente.`);
      } catch (e) {
        return responder(`❌ La sesión no responde: ${e.message}\nRenueva con *!jam2 login*.`);
      }
    }

    if (!orden) return responder(AYUDA);
    if (!Cliente.haySesion()) return responder(MSG_LOGIN);

    const citado = citadoDe(msg);
    if (!citado) return responder('🕸️ Responde a un audio o video con *!jam2 <voz>*.');
    if (!ff.FFMPEG) return responder('❌ ffmpeg no está instalado en el servidor.');
    if (enCurso >= A_LA_VEZ) return responder(`⏳ Ya hay ${A_LA_VEZ} covers en marcha. Espera a que termine alguno.`);

    const soloAudio = args.length > 1 && /^audio$/i.test(args.at(-1));
    // Los de ver una vez no se reenvían: de esos sale solo el sonido
    const conVideo = citado.esVideo && !soloAudio && !citado.media.viewOnce;
    const { voces: pedidas, canta } = leerPedido(soloAudio ? args.slice(0, -1) : args);
    if (!pedidas.length) return responder(AYUDA);
    if (pedidas.length > MAX_VOCES) return responder(`⚠️ Como mucho ${MAX_VOCES} voces por canción.`);
    if (pedidas.some(v => Math.abs(v.tono) > 24)) return responder('⚠️ El tono va de -24 a +24.');
    const conOctava = (voz, tono) => Math.max(-24, Math.min(24, (canta && JamApi.octava(voz, canta) || 0) + tono)); // si el género de la voz es desconocido, no toca nada
    const esNota = citado.media.ptt;
    const enviar = async (audio, original) => {
      const video = conVideo && await ponerAudio(original, audio, citado.type === 'document').catch(e => { console.error('[JAM2] video:', e.message); return null; });
      if (video) return sock.sendMessage(groupJid, { video, mimetype: 'video/mp4', ...(citado.redondo && { ptv: true }), ...(citado.media.seconds > MAX_SEGUNDOS && { caption: `✂️ Solo los primeros ${MAX_SEGUNDOS / 60} minutos.` }) }, { quoted: msg });
      const contenido = esNota
        ? { audio: await require('../lib/voz-fish').aOgg([], stdin => stdin.end(audio)), mimetype: 'audio/ogg; codecs=opus', ptt: true }
        : { audio, mimetype: 'audio/mpeg' };
      const enviado = await sock.sendMessage(groupJid, contenido, { quoted: msg });
      if (conVideo) await responder('⚠️ No pude volver a montar el video, así que te dejo el audio.');
      return enviado;
    };
    enCurso++; // pegado al try: cualquier salida posterior libera el turno
    try {
      const usuario = await Cliente.estadoSesion();
      const usaWeb = Cliente.planCubre(usuario);
      const original = await module.exports.descargar(citado);
      const mp3 = await aMp3(original, citado.esVideo ? 'video' : citado.type);

      if (usaWeb) {
        const voces = [];
        for (const { nombre, tono } of pedidas) {
          const voz = await Cliente.resolverVoz(nombre);
          if (!voz) return responder(`🔎 No encontré la voz "${nombre}". Prueba con un alias de !jam list (${Cliente.nombresFijos()}), o con el código de *!jam voces <nombre>*.`);
          if (voces.some(v => v.id === voz.id)) return responder(`⚠️ *${voz.nombre}* está repetida. Pon voces distintas.`);
          voces.push({ ...voz, tono: conOctava(voz, tono) });
        }
        const nombres = voces.map(v => v.nombre).join(' + ');
        const tipo = ['Cover', 'Dueto', 'Trío'][voces.length - 1] || 'Grupo';
        const audio = await Cliente.convertir(mp3, voces, { nombre: `${tipo} ${nombres} (bot)`.slice(0, 100) });
        return await enviar(audio, original);
      }

      // Plan sin cobertura web: API de pago como último recurso (igual que !jam)
      if (pedidas.length > 1) return responder('💳 Tu plan web no cubre este cover, y los duetos solo salen por la web. Con una sola voz puedo usar el API de pago.');
      await responder('💳 Tu plan web no cubre este cover; uso el *API de pago* (~$0.05/min) como respaldo…');
      const [{ nombre, tono: pedido }] = pedidas;
      const vozApi = await JamApi.elegirVoz(nombre);
      if (!vozApi) return responder(`🔎 Tampoco encontré la voz "${nombre}" en el API.`);
      const tono = conOctava(vozApi, pedido);
      const hecho = await JamApi.convertir(mp3, vozApi, { tono });
      return await enviar(hecho, original);
    } catch (e) {
      console.error('[JAM2]', e.message);
      return responder(`❌ !jam2 no pudo: ${String(e.message || e).slice(0, 200)}.`);
    } finally {
      enCurso--;
    }
  },
};
