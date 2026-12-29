const { mkdtemp, rm } = require('node:fs/promises');
const { createWriteStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const path = require('node:path');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');
const Llamadas = require('../lib/llamadas');
const { consultar } = require('../lib/stellarwa');
const { abrirHttp, limitarFlujo } = require('../lib/http-publico');
const { bajarAudioYouTube, entradaYouTube, MAX_BYTES_AUDIO } = require('../lib/youtube');

const ARCHIVO = 'playcall.json';
const ESPERA_MS = 5 * 60_000; // entre llamadas a una misma persona
const estado = { noLlamar: [], ...U.loadJSON(ARCHIVO, {}) }; // números y LID de quien no quiere llamadas
const ultimas = new Map(); // número -> cuándo se le llamó
let actual = null; // { control, pidio }: solo una llamada a la vez

const claves = async (sock, ...jids) => {
  const todos = (await Promise.all(jids.filter(Boolean).map(j => U.jidsDeUsuario(sock, j)))).flat();
  return [...new Set(todos.map(j => U.userNum(j)).filter(Boolean))];
};

async function descargar(entrada, texto, dir) {
  try {
    const { json } = await consultar('/dl/youtubeplay', { ...(entrada.startsWith('https://') ? { url: entrada } : { query: texto }), type: 'mp3' }, { timeoutMs: 15_000 });
    const pista = json?.result;
    if (!pista?.dl || /\.mp4$/i.test(pista.fileName || '')) throw new Error('sin audio');
    const audio = path.join(dir, 'api.mp3');
    const signal = AbortSignal.timeout(60_000);
    const { res } = await abrirHttp(pista.dl, { headers: {}, signal });
    if (res.statusCode !== 200) { res.destroy(); throw new Error(`HTTP ${res.statusCode}`); }
    await pipeline(res, limitarFlujo(MAX_BYTES_AUDIO).flujo, createWriteStream(audio), { signal });
    return { audio, titulo: String(pista.title || texto).slice(0, 100) };
  } catch (e) {
    console.error('[PLAYCALL] Stellarwa:', e.message);
    return bajarAudioYouTube(entrada, dir, { etiqueta: 'PLAYCALL', maxSegundos: 900 });
  }
}

const FINALES = {
  fin: (q, s) => `✅ ${q} escuchó la canción completa (${s} s).`,
  colgo: (q, s) => `📴 ${q} colgó a los ${s} s.`,
  limite: q => `⏱️ La llamada con ${q} llegó al máximo de 10 minutos.`,
  rechazada: q => `📵 ${q} rechazó la llamada.`,
  'sin-respuesta': q => `🔕 ${q} no contestó.`,
  cancelada: () => '✅ Llamada cancelada.',
  fallo: () => '❌ La llamada falló. Las llamadas del bot son experimentales: prueba otra vez en un momento.',
};

module.exports = {
  name: 'playcall',
  public: true,
  segundoPlano: true,
  descargar,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply }) => {
    const responder = (texto, mentions) => reply({ text: U.aPrefijo(texto), ...(mentions && { mentions }) });
    const sub = args.join(' ').trim().toLowerCase();

    // Cualquiera puede decidir que no lo llamen
    if (sub === 'off' || sub === 'on') {
      const mias = await claves(sock, senderJid, senderPn);
      estado.noLlamar = estado.noLlamar.filter(c => !mias.includes(c));
      if (sub === 'off') estado.noLlamar.push(...mias);
      U.saveJSON(ARCHIVO, { noLlamar: estado.noLlamar });
      return responder(sub === 'off' ? '🔕 Listo, nadie podrá llamarte con *!playcall*. Para volver a permitirlo: *!playcall on*' : '🔔 Listo, ya te pueden llamar con *!playcall*.');
    }
    const owner = U.isBotOwner(senderJid, senderPn);
    if (sub === 'stop') {
      if (!actual) return responder('📞 No hay ninguna llamada en curso.');
      if (!owner && !(await claves(sock, senderJid, senderPn)).some(c => actual.personas.includes(c))) return responder('🔒 Solo puede colgar un owner o VIP, o la persona a la que se llama.');
      actual.control.abort();
      return;
    }
    if (!owner) return responder('🔒 Solo los owners y VIP pueden hacer llamadas con !playcall.');
    if (!groupJid?.endsWith('@g.us')) return responder('❌ !playcall solo funciona en grupos.');

    const mencion = U.getMentionedJid(msg) || msg.message?.extendedTextMessage?.contextInfo?.participant;
    const cancion = args.filter(a => !/^@\S+$/.test(a)).join(' ').trim();
    if (!mencion || !cancion) return responder('Uso: *!playcall @usuario <canción o enlace de YouTube>*\n*!playcall stop* cuelga · *!playcall off* evita que te llamen');
    const entrada = entradaYouTube(cancion);
    if (!entrada) return responder('❌ Usa un enlace a un video de YouTube o busca por nombre.');
    if (actual) return responder('📞 Ya hay una llamada en curso. Espera a que termine o usa *!playcall stop*.');

    const control = new AbortController();
    actual = { control, personas: [] };
    let dir;
    try {
      const jid = await Nombres.enGrupo(sock, groupJid, mencion);
      if (!jid) return await responder('❌ Esa persona no está en el grupo.');
      const quien = `@${U.userNum(jid)}`;
      const suyas = actual.personas = await claves(sock, jid, mencion);
      const delBot = [sock.user?.id, sock.user?.lid].filter(Boolean).map(j => U.userNum(j));
      if (suyas.some(c => delBot.includes(c))) return await responder('🤖 No puedo llamarme a mí mismo.');
      if (suyas.some(c => estado.noLlamar.includes(c))) return await responder(`🔕 ${quien} no quiere recibir llamadas del bot.`, [jid]);
      const falta = Math.max(...suyas.map(c => (ultimas.get(c) || 0) + ESPERA_MS)) - Date.now();
      if (falta > 0) return await responder(`⏳ Ya se llamó hace poco a ${quien}. Espera ${Math.ceil(falta / 60_000)} min.`, [jid]);

      await responder(`🔎 Buscando *${cancion.slice(0, 100)}*…`);
      dir = await mkdtemp(path.join(U.TMP_DIR, 'playcall-'));
      let pista;
      try { pista = await module.exports.descargar(entrada, cancion, dir); }
      catch (e) {
        console.error('[PLAYCALL]', e.message);
        return await responder('❌ No pude descargar esa canción. Prueba con otra o con el enlace.');
      }
      if (control.signal.aborted) return await responder(FINALES.cancelada());
      for (const c of suyas) ultimas.set(c, Date.now());
      await responder(`📞 Llamando a ${quien}…\n🎵 *${pista.titulo}*`, [jid]);
      const r = await Llamadas.llamarConAudio({
        sock, jid, archivo: pista.audio, señal: control.signal,
        alContestar: () => { responder(`🎶 ${quien} contestó: ya está sonando.`, [jid]).catch(() => {}); },
      });
      await responder(FINALES[r.motivo](quien, r.segundos), [jid]);
    } catch (e) {
      console.error('[PLAYCALL]', e.message);
      await responder(FINALES.fallo());
    } finally {
      actual = null;
      if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[PLAYCALL]', e.code));
    }
  },
};
