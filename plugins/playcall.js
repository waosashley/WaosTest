const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');
const Llamadas = require('../lib/llamadas');
const P = require('../lib/playcall');
const { entradaYouTube } = require('../lib/youtube');

const FINALES = {
  fin: (q, s) => `✅ ${q} escuchó la canción completa (${s} s).`,
  colgo: (q, s) => `📴 ${q} colgó a los ${s} s.`,
  limite: q => `⏱️ La llamada con ${q} llegó al máximo de 10 minutos.`,
  rechazada: q => `📵 ${q} rechazó la llamada.`,
  'sin-respuesta': q => `🔕 ${q} no contestó.`,
  cancelada: () => '✅ Llamada cancelada.',
  fallo: () => '❌ La llamada falló. Las llamadas del bot son experimentales: prueba otra vez en un momento.',
};

const NO = {
  bot: () => '🤖 No puedo llamarme a mí mismo.',
  off: q => `🔕 ${q} no quiere recibir llamadas del bot.`,
  espera: (q, min) => `⏳ Ya se llamó hace poco a ${q}. Espera ${min} min.`,
};

module.exports = {
  name: 'playcall',
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply, subbot, abierto }) => {
    const responder = (texto, mentions) => reply({ text: U.aPrefijo(texto), ...(mentions && { mentions }) });
    const sub = args.join(' ').trim().toLowerCase();

    // Cualquiera puede decidir que no lo llamen
    if (sub === 'off' || sub === 'on') {
      await P.permitir(sock, [senderJid, senderPn], sub === 'on');
      return responder(sub === 'off' ? '🔕 Listo, nadie podrá llamarte con *!playcall*. Para volver a permitirlo: *!playcall on*' : '🔔 Listo, ya te pueden llamar con *!playcall*.');
    }
    // Con el subbot solo llama la dueña principal
    const owner = subbot ? U.esPrincipalVerdadera(senderJid, senderPn) : U.isBotOwner(senderJid, senderPn);
    if (sub === 'stop') {
      const actual = P.enCurso();
      if (!actual) return responder('📞 No hay ninguna llamada en curso.');
      if (!owner && !(await P.claves(sock, senderJid, senderPn)).some(c => actual.personas.includes(c))) return responder('🔒 Solo puede colgar un owner o VIP, o la persona a la que se llama.');
      actual.control.abort();
      return;
    }
    if (!owner && (subbot || !abierto)) return responder(subbot ? '🔒 Solo la dueña principal puede llamar con el subbot.' : '🔒 Solo los owners y VIP pueden hacer llamadas con !playcall.');
    if (!groupJid?.endsWith('@g.us')) return responder('❌ !playcall solo funciona en grupos.');

    const mencion = U.getMentionedJid(msg) || msg.message?.extendedTextMessage?.contextInfo?.participant;
    const cancion = args.filter(a => !/^@\S+$/.test(a)).join(' ').trim();
    if (!mencion || !cancion) return responder('Uso: *!playcall @usuario <canción o enlace de YouTube>*\n*!playcall stop* cuelga · *!playcall off* evita que te llamen');
    const entrada = entradaYouTube(cancion);
    if (!entrada) return responder('❌ Usa un enlace a un video de YouTube o busca por nombre.');
    const reserva = P.ocupar();
    if (!reserva) return responder('📞 Ya hay una llamada en curso. Espera a que termine o usa *!playcall stop*.');

    const señal = reserva.control.signal;
    let dir;
    try {
      const jid = await Nombres.enGrupo(sock, groupJid, mencion);
      if (!jid) return await responder('❌ Esa persona no está en el grupo.');
      const quien = `@${U.userNum(jid)}`;
      const no = await P.revisar(reserva, sock, jid, mencion);
      if (no) return await responder(NO[no.no](quien, no.minutos), [jid]);

      await responder(`🔎 Buscando *${cancion.slice(0, 100)}*…`);
      dir = await mkdtemp(path.join(U.TMP_DIR, 'playcall-'));
      let pista;
      try { pista = await P.descargar(entrada, cancion, dir); }
      catch (e) {
        console.error('[PLAYCALL]', e.message);
        return await responder('❌ No pude descargar esa canción. Prueba con otra o con el enlace.');
      }
      if (señal.aborted) return await responder(FINALES.cancelada());
      P.anotar(reserva);
      await responder(`📞 Llamando a ${quien}…\n🎵 *${pista.titulo}*`, [jid]);
      const r = await Llamadas.llamarConAudio({
        sock, jid, archivo: pista.audio, señal,
        alContestar: () => { responder(`🎶 ${quien} contestó: ya está sonando.`, [jid]).catch(() => {}); },
      });
      if (r.motivo === 'fallo') P.olvidar(reserva);
      await responder(FINALES[r.motivo](quien, r.segundos), [jid]);
    } catch (e) {
      console.error('[PLAYCALL]', e.message);
      P.olvidar(reserva);
      await responder(FINALES.fallo());
    } finally {
      P.soltar(reserva);
      if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[PLAYCALL]', e.code));
    }
  },
};
