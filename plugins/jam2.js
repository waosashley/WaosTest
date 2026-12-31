// !jam2 — covers con la suscripción web de Jammable (ilimitada) en vez del API de pago.
// Principal: sesión web + API interna (lib/jamweb/cliente.js). Si falla, recurre al API
// oficial de pago (lib/jammable.js) avisando que cobra por minuto.
//  !jam2 login     → enlace de escritorio remoto para iniciar sesión y calibrar
//  !jam2 estado    → usuario, plan y salud de la sesión web
//  !jam2 logout    → borra la sesión guardada
//  !jam2 <voz>     → (respondiendo a un audio/vídeo) cover con la voz de la web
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
    await ff.runFFmpeg(['-i', `${base}.in`, '-t', String(MAX_SEGUNDOS), '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3', `${base}.mp3`], '-');
    return fs.readFileSync(`${base}.mp3`);
  } catch (e) {
    if (/matches no streams|for option 'map'/i.test(e.message)) throw new Error(`ese ${tipo === 'video' ? 'video' : 'archivo'} no tiene sonido`);
    throw new Error('no pude leer el audio de ese archivo. Reenvíalo y responde al nuevo');
  } finally {
    for (const x of ['in', 'mp3']) fs.rmSync(`${base}.${x}`, { force: true });
  }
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
  privado: true, // y la dueña también puede usarlo en el privado (para login/estado)
  segundoPlano: true,
  descargar, // por si las pruebas lo cambian
  run: async ctx => {
    const { sock, msg, groupJid, senderJid, senderPn, args, reply, subbot } = ctx;
    if (subbot) return;
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    const orden = (args[0] || '').toLowerCase();
    const esDuena = U.esPrincipalReal(senderJid, senderPn);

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

    const citado = U.getQuotedMedia(msg);
    const sirve = citado && (['audio', 'video'].includes(citado.type) || (citado.type === 'document' && /^(audio|video)\//.test(citado.media.mimetype || '')));
    if (!sirve) return responder('🕸️ Responde a un audio o video con *!jam2 <voz>*.');
    if (!ff.FFMPEG) return responder('❌ ffmpeg no está instalado en el servidor.');
    if (enCurso >= A_LA_VEZ) return responder(`⏳ Ya hay ${A_LA_VEZ} covers en marcha. Espera a que termine alguno.`);

    const { voces: pedidas, canta } = leerPedido(args);
    if (!pedidas.length) return responder(AYUDA);
    if (pedidas.length > MAX_VOCES) return responder(`⚠️ Como mucho ${MAX_VOCES} voces por canción.`);
    if (pedidas.some(v => Math.abs(v.tono) > 24)) return responder('⚠️ El tono va de -24 a +24.');
    const conOctava = (voz, tono) => Math.max(-24, Math.min(24, (canta && JamApi.octava(voz, canta) || 0) + tono)); // si el género de la voz es desconocido, no toca nada
    const esNota = citado.media.ptt;
    enCurso++; // pegado al try: cualquier salida posterior libera el turno
    try {
      const usuario = await Cliente.estadoSesion();
      const usaWeb = Cliente.planCubre(usuario);
      const mp3 = await aMp3(await module.exports.descargar(citado), citado.type);

      if (usaWeb) {
        await responder(`🕸️ Buscando ${pedidas.length > 1 ? 'las voces' : 'la voz'} de *${pedidas.map(v => v.nombre).join(', ')}* en la web de Jammable…`);
        const voces = [];
        for (const { nombre, tono } of pedidas) {
          const voz = await Cliente.resolverVoz(nombre);
          if (!voz) return responder(`🔎 No encontré la voz "${nombre}". Prueba con un alias de !jam list (${Cliente.nombresFijos()}), o con el código de *!jam voces <nombre>*.`);
          if (voces.some(v => v.id === voz.id)) return responder(`⚠️ *${voz.nombre}* está repetida. Pon voces distintas.`);
          voces.push({ ...voz, tono: conOctava(voz, tono) });
        }
        const nombres = voces.map(v => v.nombre).join(' + ');
        const tonos = voces.filter(v => v.tono).map(v => `${voces.length > 1 ? `${v.nombre} ` : ''}${v.tono > 0 ? '+' : ''}${v.tono} semitonos${Math.abs(v.tono) === 12 ? ' (una octava)' : ''}`);
        const tipo = ['Cover', 'Dueto', 'Trío'][voces.length - 1] || 'Grupo';
        await responder(`🎤 ${tipo} con *${nombres}* (via web, no gasta saldo). Suele tardar 1–3 min…${tonos.length ? ` Ajusto el tono: ${tonos.join(', ')}.` : ''}`);
        const audio = await Cliente.convertir(mp3, voces, { nombre: `${tipo} ${nombres} (bot)`.slice(0, 100) });
        const contenido = esNota
          ? { audio: await require('../lib/voz-fish').aOgg([], stdin => stdin.end(audio)), mimetype: 'audio/ogg; codecs=opus', ptt: true }
          : { audio, mimetype: 'audio/mpeg' };
        return await sock.sendMessage(groupJid, contenido, { quoted: msg });
      }

      // Plan sin cobertura web: API de pago como último recurso (igual que !jam)
      if (pedidas.length > 1) return responder('💳 Tu plan web no cubre este cover, y los duetos solo salen por la web. Con una sola voz puedo usar el API de pago.');
      await responder('💳 Tu plan web no cubre este cover; uso el *API de pago* (~$0.05/min) como respaldo…');
      const [{ nombre, tono: pedido }] = pedidas;
      const vozApi = await JamApi.elegirVoz(nombre);
      if (!vozApi) return responder(`🔎 Tampoco encontré la voz "${nombre}" en el API.`);
      const tono = conOctava(vozApi, pedido);
      const hecho = await JamApi.convertir(mp3, vozApi, { tono });
      const contenido = esNota
        ? { audio: await require('../lib/voz-fish').aOgg([], stdin => stdin.end(hecho)), mimetype: 'audio/ogg; codecs=opus', ptt: true }
        : { audio: hecho, mimetype: 'audio/mpeg' };
      return await sock.sendMessage(groupJid, contenido, { quoted: msg });
    } catch (e) {
      console.error('[JAM2]', e.message);
      return responder(`❌ !jam2 no pudo: ${String(e.message || e).slice(0, 200)}.`);
    } finally {
      enCurso--;
    }
  },
};
