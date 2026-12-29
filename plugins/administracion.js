const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Sitio = require('../lib/administracion-sitio');

const RESPUESTAS = {
  ya: 'ℹ️ Tu página ya estaba confirmada.',
  nada: 'ℹ️ No tienes ninguna página abierta. Escribe *!administracion* para recibir tu enlace.',
  caducado: '⌛ Ese código ya caducó. Pide otro en la página.',
  mal: '❌ Ese código no es el de tu página. Mira que sea el que ves ahora mismo en ella.',
  cerrada: '🔒 Demasiados códigos equivocados: cerré la página. Escribe *!administracion* para empezar de nuevo.',
};
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Página web para administrar las comunidades y los grupos de quien la pide. Público porque quien administra
// la comunidad puede escribir desde un grupo en el que no es admin; el permiso de verdad se mira aquí y en cada clic.
module.exports = {
  name: 'administracion',
  aliases: ['administración', 'administrar'],
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    if (!groupJid.endsWith('@g.us')) return reply({ text: U.aPrefijo('ℹ️ Escribe *!administracion* en uno de tus grupos.') });
    if (subbot) return reply({ text: '⚠️ La administración web solo funciona en grupos donde está el bot principal.' });
    const responder = texto => reply({ text: U.aPrefijo(texto) });
    const enPrivado = texto => U.relayPrivadoEnGrupo(sock, groupJid, senderJid, { extendedTextMessage: { text: U.aPrefijo(`${texto}\n\n🤫 Este mensaje solo lo puedes ver tú`) } });
    const orden = args.join('').toLowerCase();
    const ids = await Sitio.identificar([senderJid, senderPn], sock);
    if (!ids.length) return responder('⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.');

    if (orden === 'salir') return responder(Sitio.salir(ids) ? '🔒 Cerré tu página de administración. El enlace ya no funciona.' : 'ℹ️ No tenías ninguna página abierta.');
    if (/^\d+$/.test(orden)) {
      const { estado, desde } = Sitio.confirmar(ids, orden);
      if (estado !== 'ok') return responder(RESPUESTAS[estado]);
      return enPrivado(`✅ *Página confirmada*: ${desde}.\n\n⚠️ Si no eres tú quien la tiene abierta, escribe *!administracion salir* ahora mismo.`)
        .catch(e => { console.error('[ADMINISTRACION]', e.message); return responder('✅ Página confirmada. Si no eras tú, escribe *!administracion salir*.'); });
    }
    if (orden) return responder('Uso: *!administracion* (abre tu página), *!administracion <código>* (la confirma) o *!administracion salir* (la cierra).');

    let mio;
    try { mio = await Sitio.alcance(ids); }
    catch (e) {
      console.error('[ADMINISTRACION]', e.message);
      return responder('❌ No pude comprobar tus grupos en WhatsApp. Prueba otra vez en un momento.');
    }
    if (!mio.comunidades.length && !mio.grupos.length) return responder('🔒 No eres admin de ninguna comunidad ni grupo donde esté el bot.');

    if (!Sitio.rapido()) await responder('⏳ Preparando tu página, puede tardar un minuto…');
    try {
      const url = await Sitio.enlace(ids, msg.pushName);
      const detectado = [
        mio.comunidades.length && `${plural(mio.comunidades.length, 'comunidad', 'comunidades')} con ${plural(mio.comunidades.reduce((n, c) => n + c.grupos.length, 0), 'grupo', 'grupos')}`,
        mio.grupos.length && plural(mio.grupos.length, mio.comunidades.length ? 'grupo suelto' : 'grupo', mio.comunidades.length ? 'grupos sueltos' : 'grupos'),
      ].filter(Boolean).join(' y ');
      await enviarEnlace(sock, groupJid, { solo: senderJid, url, boton: '🛡️ Abrir administración', texto: `🛡️ *Tu administración*\nEres admin de ${detectado}.\n${url}\n\n1️⃣ Abre el enlace: verás un código de 6 cifras.\n2️⃣ Escríbelo aquí así: *!administracion 123456* (con tu código)\n\n⏱️ El enlace caduca en 10 minutos y deja de servir al confirmarlo. Si no te carga, ábrelo en Chrome o Safari.\n⚠️ Escribe solo el código que veas en tu propia pantalla, nunca uno que te mande otra persona. Nadie del bot te lo va a pedir.\n\n🤫 Este mensaje solo lo puedes ver tú` });
    } catch (e) {
      console.error('[ADMINISTRACION]', e.message);
      return responder('❌ No se pudo abrir la página. Prueba otra vez en un momento.');
    }
  },
};
