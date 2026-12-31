const U = require('../lib/utils');
const PClub = require('../lib/pclub');
const { hayClave } = require('../lib/fishaudio');
const { enviarEnlace } = require('../lib/boton-enlace');
const Sitio = require('../lib/pclub-sitio');

const AYUDA = [
  '🎬 *IA de The P-Club* (hecha por fans, no oficial)',
  '*!pclub <mensaje>* — habla con el elenco o pregunta por la serie',
  '*!pclub saori <mensaje>* — te contesta solo ese personaje; también con dos: *!pclub vanny y misi <mensaje>*',
  'Si nombras a otra voz del bot (Miku, Teto, Gru, Mita...), también se mete en la charla.',
  '*!pclub modo solo* — en el grupo contesta solo el personaje al que le hablan (los modos los ponen los admins)',
  '*!pclub modo grupo* — los demás personajes también se meten',
  '*!pclub modo unificado* — como grupo, pero todos en un solo audio',
  '*!pclub escena <idea>* — improvisan un mini episodio; con el audio activado, en una sola nota de voz. Si nombras a Miku, Teto u otra voz del bot, también actúa',
  '*!pclub web* — abre una página para montar un escenario: qué pasa, qué personajes hay y qué papel hace cada uno. Se adaptan a lo que se diga en el grupo. *!pclub web off* lo termina (admins)',
  '*!pclub guion <diálogos>* — interpretan con voz tu guion tal como lo escribas, o el del mensaje al que respondas. Pon quién habla y cómo: *[NATSUKI — Gritando]* o *Saori: hola*. Con *!pclub escena* también se detecta solo.',
  '*!pclub register <nombre>* — te llamarán por ese nombre en todos los grupos; *!pclub unregister* lo quita',
  '*!pclub elenco* — muestra los personajes y cuáles tienen voz',
  'Responde a uno de sus mensajes para seguir la conversación, o al de otra persona con *!pclub <mensaje>* para que lo tengan en cuenta.',
  'También ven fotos: responde a una con *!pclub <mensaje>* o envíala con el comando en el pie de foto.',
  '*!pclub reset* — olvida la conversación del grupo (admins); se hace solo cada día a las 3:00 a. m.',
  '*!pclub on* / *!pclub off* — activa o apaga la IA en el grupo (owners)',
  'La dueña y los owners pueden usarlo siempre y con audio, aunque esté apagado en el grupo.',
  '*!pclub limit <número>* — máximo de palabras por respuesta en el grupo, y también en !saori, !vanny y las demás voces del elenco; *!pclub limit off* lo quita (lo ponen los owners; a ellos y a la dueña no les afecta)',
  '*!pclub audio on* / *!pclub audio off* — contesta con las voces de los personajes; quien no tenga voz contesta por escrito (owners)',
].join('\n');

const MODOS = {
  solo: '👤 Modo del grupo: *solo*. Contesta únicamente el personaje al que le hablen.',
  grupo: '👥 Modo del grupo: *grupo*. Los demás personajes pueden meterse en las charlas.',
  unificado: '🎧 Modo del grupo: *unificado*. Los demás también se meten, y hablan todos en un solo audio.',
};

function elenco(groupJid) {
  const nombres = Object.keys(PClub.PERSONAJES);
  const conVoz = nombres.filter(n => PClub.VOCES[n]);
  const sinVoz = nombres.filter(n => !PClub.VOCES[n]);
  const estado = !PClub.activo(groupJid) ? 'apagada' : PClub.conAudio(groupJid) ? 'activada, con audio' : 'activada, por escrito';
  return [
    '🎬 *Elenco de The P-Club*',
    '',
    `🎙️ *Con voz (${conVoz.length})*`,
    ...conVoz.map(n => `• ${n} → !${PClub.VOCES[n].name} <texto>`),
    '',
    `💬 *Solo por escrito (${sinVoz.length})*`,
    ...sinVoz.map(n => `• ${n}`),
    '',
    'Para hablar con cualquiera: !pclub <personaje> <mensaje>',
    `IA en este grupo: ${estado}.`,
  ].join('\n');
}

async function web({ sock, msg, groupJid, senderJid, senderPn, subbot, reply, responder, puede, apagar }) {
  if (subbot) return responder('⚠️ Los escenarios solo funcionan en grupos donde está el bot principal.');
  if (!puede) return responder('🔒 Los escenarios de The P-Club los montan los admins del grupo.');
  if (apagar) return responder(PClub.Escenario.terminar(groupJid) ? '🎬 Escenario terminado. The P-Club vuelve a ser como siempre.' : 'ℹ️ No hay ningún escenario en marcha en este grupo.');
  try {
    const ids = await Sitio.identificar([senderJid, senderPn], sock);
    const grupos = ids.length ? await Sitio.destinos(ids) : [];
    if (!grupos.length) return responder('🎬 La IA de The P-Club está apagada en tus grupos. Un owner puede activarla con *!pclub on*.');
    if (!Sitio.rapido()) await responder('⏳ Preparando tu página, puede tardar un minuto…');
    const url = await Sitio.enlace(ids, msg.pushName, groupJid, senderJid, senderPn);
    // Sale en el grupo, pero solo lo ve quien lo pidió
    await enviarEnlace(sock, groupJid, { solo: senderJid, url, boton: '🎬 Montar escenario', texto: `🎬 *Escenario de The P-Club*\nElige qué pasa, quién sale y qué papel hace cada uno:\n${url}\n\n⏱️ El enlace caduca en 10 minutos y sirve una sola vez. No lo reenvíes: quien lo abra podría montar escenarios en tu nombre.\n\n🤫 Este mensaje solo lo puedes ver tú` });
  } catch (e) {
    console.error('[PCLUB-WEB]', e.message);
    return responder('❌ No se pudo abrir la página. Prueba otra vez en un momento.');
  }
}

module.exports = {
  name: 'pclub',
  public: true,
  ownersSiempre: true,
  segundoPlano: true, // la IA puede tardar: no frena los demás mensajes del grupo
  run: async ({ sock, msg, groupJid, senderJid, senderPn, isAdmin, args, commandText, reply, subbot }) => {
    const siempre = PClub.siempre({ senderJid, senderPn, subbot, msg });
    const responder = texto => reply({ text: U.aPrefijo(texto) });
    if (!groupJid?.endsWith('@g.us')) return responder('❌ !pclub solo funciona en grupos.');
    const texto = args.join(' ').trim() || (PClub.imagenDe(msg) ? '¿Qué opinan de esta foto?' : '');
    const sub = texto.toLowerCase();
    if (!sub || sub === 'help') return responder(AYUDA);
    if (sub === 'elenco') return responder(elenco(groupJid));

    const pagina = sub.match(/^(?:web|escenario)(?: (off|fin|stop))?$/);
    if (pagina) return web({ sock, msg, groupJid, senderJid, senderPn, subbot, reply, responder, puede: isAdmin || siempre, apagar: !!pagina[1] });

    if (sub === 'on' || sub === 'off') {
      // Cada respuesta gasta saldo de DeepSeek, así que decide un owner en qué grupos se usa
      if (!U.isBotOwner(senderJid, senderPn)) return responder('🔒 Solo los owners y VIP pueden activar o apagar !pclub.');
      PClub.cambiarActivo(groupJid, sub === 'on');
      return responder(sub === 'on' ? '🎬 IA de The P-Club activada en este grupo. Prueba con !pclub hola' : '✅ IA de The P-Club apagada en este grupo.');
    }
    if (/^audio( (on|off))?$/.test(sub)) {
      if (sub === 'audio') return responder(`🎙️ Modo audio: ${PClub.conAudio(groupJid) ? 'activado' : 'apagado'}. Usa *!pclub audio on* o *!pclub audio off*.`);
      // Las voces gastan Fish Audio: también lo decide un owner
      if (!U.isBotOwner(senderJid, senderPn)) return responder('🔒 Solo los owners y VIP pueden cambiar el modo audio.');
      const on = sub === 'audio on';
      if (on && !hayClave()) return responder('❌ Falta la variable FISH_API_KEY en el servidor.');
      PClub.cambiarAudio(groupJid, on);
      if (on) PClub.cambiarActivo(groupJid, true);
      return responder(on ? `🎙️ Modo audio activado. Tienen voz: ${Object.keys(PClub.VOCES).join(', ')}. El resto contesta por escrito.` : '✅ Modo audio apagado: vuelven a contestar por escrito.');
    }
    const limite = sub.match(/^l[ií]mite?(?: (\S+))?$/);
    if (limite) {
      const { min, max } = PClub.LIMITES, n = /^\d+$/.test(limite[1] || '') ? Number(limite[1]) : 0;
      const uso = `Usa *!pclub limit <número>* (de ${min} a ${max}) o *!pclub limit off*.`;
      if (!limite[1]) return responder(`📏 Límite de palabras: ${PClub.limiteDe(groupJid) || 'sin límite puesto'}. ${uso}`);
      // Respuestas más largas gastan más, también en voces: lo decide un owner
      if (!U.isBotOwner(senderJid, senderPn)) return responder('🔒 Solo los owners y VIP pueden cambiar el límite de palabras.');
      if (limite[1] !== 'off' && (n < min || n > max)) return responder(`⚠️ Ese número no vale. ${uso}`);
      PClub.cambiarLimite(groupJid, n);
      return responder(n ? `📏 Listo: cada respuesta de The P-Club tendrá como máximo *${n}* palabras en este grupo, y lo mismo los textos de !saori, !vanny y las demás voces del elenco. Las escenas no cambian, y a la dueña y los owners no les afecta.` : '✅ Límite quitado: vuelven a contestar como siempre.');
    }
    // Vale para todo el grupo: verlo puede cualquiera, cambiarlo solo los admins
    const modo = sub.match(/^(?:modo(?: (solo|grupo|unificado))?|(solo|grupo|unificado))$/);
    if (modo) {
      const elegido = modo[1] || modo[2];
      if (elegido && !isAdmin && !siempre) return responder('❌ Solo los admins pueden cambiar el modo de The P-Club en el grupo.');
      if (elegido) PClub.cambiarModo(groupJid, elegido);
      const actual = PClub.modoDe(groupJid);
      const sinAudio = actual === 'unificado' && !siempre && !PClub.conAudio(groupJid) ? '\n⚠️ El audio está apagado en este grupo, así que de momento contestan por escrito.' : '';
      return responder(`${MODOS[actual]}${sinAudio}\n\nCámbialo con ${PClub.MODOS.filter(m => m !== actual).map(m => `*!pclub modo ${m}*`).join(' o ')}`);
    }
    // Cada persona elige su propio nombre, así que puede usarlo cualquiera
    const registro = texto.match(/^(?:register|registrar)(?:\s+(.+))?$/is);
    if (registro) {
      const actual = PClub.nombreRegistrado(senderJid, senderPn);
      if (!registro[1]) return responder(`${actual ? `📝 The P-Club te conoce como *${actual}*. Para cambiarlo` : '📝 Aún no tienes nombre en The P-Club. Para ponerlo'}, usa *!pclub register <nombre>*.`);
      const { nombre, error } = await PClub.registrarNombre({ sock, senderJid, senderPn, nombre: registro[1] });
      return responder({
        formato: `⚠️ Ese nombre no vale: usa letras o números, sin emojis ni símbolos (máx. ${PClub.MAX_NOMBRE} caracteres).`,
        personaje: '⚠️ Ese nombre es de un personaje de The P-Club. Elige otro.',
        ocupado: '⚠️ Otra persona ya usa ese nombre. Elige otro.',
      }[error] || `📝 ¡Listo! The P-Club te llamará *${nombre}*. Para quitarlo: *!pclub unregister*`);
    }
    if (/^(?:unregister|desregistrar)$/.test(sub)) {
      const antes = await PClub.quitarNombre({ sock, senderJid, senderPn });
      return responder(antes ? `✅ Listo, ya no te llamarán *${antes}*. Volverán a ver el nombre de tu perfil de WhatsApp.` : '📝 No tenías ningún nombre registrado.');
    }
    if (sub === 'reset') {
      if (!isAdmin) return responder('❌ Solo los admins pueden usar !pclub reset.');
      PClub.olvidar(groupJid);
      return responder('✅ Conversación de The P-Club olvidada.');
    }

    if (!siempre && !PClub.activo(groupJid)) return responder('🎬 La IA de The P-Club está apagada en este grupo. Un owner puede activarla con *!pclub on*.');
    const escena = /^escena\b/.test(sub), guion = /^gui[oó]n(?![\p{L}\d])/u.test(sub);
    const falta = PClub.espera(groupJid, senderJid, Date.now(), escena || guion ? PClub.ESPERA_ESCENA_MS : undefined);
    if (falta) return responder(`⏳ Espera ${falta} s para volver a preguntar.`);
    try {
      if (escena || guion) {
        // Con sus saltos de línea, que en "args" se pierden
        const crudo = commandText?.startsWith(U.getPrefix()) ? commandText.slice(U.getPrefix().length).trim().replace(/^\S+\s*/, '') : args.join(' ');
        const escrito = crudo.trim().replace(/^[\p{L}]+\s*/u, '') || (guion ? PClub.textoCitado(msg) : '');
        if (guion && !escrito) return responder('🎬 Escribe el guion después de *!pclub guion*, o responde con *!pclub guion* al mensaje que lo tenga.');
        if (await PClub.interpretarGuion({ sock, msg, groupJid, senderJid, senderPn, subbot, texto: escrito, exigir: guion, reply })) return;
      }
      await PClub.responder({ sock, msg, groupJid, senderJid, senderPn, subbot, texto: escena ? texto.slice('escena'.length) : texto, escena, reply });
    } catch (e) {
      console.error('[PCLUB]', e.message);
      await responder(`❌ !pclub falló: ${e.message}`);
    }
  },
};
