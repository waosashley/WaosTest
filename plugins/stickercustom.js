const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const SC = require('../lib/stickercustom');
const crearComandoGlobo = require('../lib/globo');
const { variantesMexico } = require('../lib/nombres');
const Perfiles = require('../lib/scustom-perfiles');
const Sitio = require('../lib/scustom-sitio');

function jidUsuario(jid) {
  return jidNormalizedUser(jid).replace(/@hosted$/, '@s.whatsapp.net').replace(/@hosted\.lid$/, '@lid');
}

async function aliasDe(jid, groupJid, ...sockets) {
  const esLid = jid.endsWith('@lid');
  const sufijo = esLid ? '@s.whatsapp.net' : '@lid';
  const metodo = esLid ? 'getPNForLID' : 'getLIDForPN';
  for (const sock of new Set(sockets.filter(Boolean))) {
    const alias = jidUsuario(await sock.signalRepository?.lidMapping?.[metodo]?.(jid).catch(() => null));
    if (alias.endsWith(sufijo)) return alias;
  }
  if (!groupJid?.endsWith('@g.us')) return '';
  for (const sock of new Set(sockets.filter(Boolean))) {
    const meta = await sock.groupMetadata?.(groupJid).catch(() => null);
    for (const p of meta?.participants || []) {
      const ids = [p.id, p.lid, p.phoneNumber].map(jidUsuario);
      if (ids.includes(jid)) {
        const alias = ids.find(id => id.endsWith(sufijo));
        if (alias) return alias;
      }
    }
  }
  return '';
}

// !scustom @usuario: sticker con la foto y el nombre de esa persona.
// !scustom: editor web de stickers propios, para todo el mundo. El enlace solo lo ve quien lo pide y entra directamente en el perfil de quien lo pide.
module.exports = {
  name: 'stickercustom',
  aliases: ['scustom'],
  public: true,
  privado: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, args, reply, senderJid, senderPn, sockPrincipal, subbot }) => {
    // !scustom @usuario o !scustom yo: sticker en caliente con la foto de perfil y nombre (no se guarda).
    // WhatsApp no permite automencionarse, así que "yo" usa al remitente.
    const quiereYo = args[0]?.toLowerCase() === 'yo';
    const mencion = U.getMentionedJid(msg) || (quiereYo ? senderJid : null);
    if (mencion) {
      let objetivo = mencion;
      if (!U.esPrincipalVerdadera(senderJid, senderPn)) {
        if (U.esPrincipalVerdadera(mencion)) {
          objetivo = senderJid;
        } else {
          const jid = jidUsuario(mencion);
          const alias = await aliasDe(jid, groupJid, sockPrincipal, sock);
          const ids = [jid, alias].filter(Boolean);
          const esDueña = U.esPrincipalVerdadera(...ids);
          const esOtraCuenta = ![senderJid, senderPn].some(id => ids.includes(jidUsuario(id)));
          if ((esDueña && esOtraCuenta) || (!esDueña && U.esPrincipalVerdadera(...ids.flatMap(variantesMexico)))) {
            objetivo = senderJid;
          } else if (!alias && esOtraCuenta) {
            return reply({ text: '⚠️ No pude verificar la identidad del usuario para crear el sticker.' });
          }
        }
      }
      // En el subbot los nombres se resuelven con el socket principal (su mapa LID→número sí está completo)
      const enCaliente = crearComandoGlobo('scustom', SC.PLANTILLA_BASE, {
        prepararPlantilla: ({ sock: s }) => SC.personajeDe(s, objetivo, sockPrincipal || s),
      });
      const resto = quiereYo ? args.slice(1) : args;
      return enCaliente.run({ sock, msg, groupJid, args: resto.filter(a => !a.startsWith('@')), reply });
    }

    const ids = await Perfiles.identidades([senderJid, senderPn], sockPrincipal, sock);
    const orden = (args[0] || '').toLowerCase();
    if (orden && orden !== 'salir') {
      return reply({ text: U.aPrefijo('🎨 *!scustom*: abre tu editor de stickers.\n🖼️ *!scustom @usuario texto*: sticker con su foto y su nombre. También puedes responder a una imagen, video o sticker.\n🙋 *!scustom yo texto*: igual, pero contigo.') });
    }
    const perfil = Perfiles.registrar(ids, msg.pushName);
    if (!perfil) return reply({ text: '⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.' });
    if (orden === 'salir') {
      return reply({ text: Sitio.echar(perfil) ? '🔒 Cerré tu editor. El enlace ya no funciona.' : 'ℹ️ No tenías el editor abierto.' });
    }
    if (!Perfiles.activo(perfil)) return reply({ text: '🚫 No puedes usar el editor de stickers.' });

    if (!Sitio.rapido()) await reply({ text: '⏳ Preparando el editor, puede tardar un minuto…' });
    let url;
    try { url = await Sitio.enlace(perfil); }
    catch (e) {
      console.error('[SCUSTOM]', e.message);
      return reply({ text: '❌ No se pudo abrir el editor. Prueba otra vez en un momento.' });
    }
    const enGrupo = groupJid.endsWith('@g.us');
    const texto = `🎨 *Tu editor de stickers*\n${url}\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. Cuando quieras volver a editar, escribe !scustom${enGrupo ? ' en el grupo' : ''} y te llega otro.\n⚠️ No lo reenvíes: quien lo abra puede cambiar tus stickers.${enGrupo ? '\n\n🤫 Este mensaje solo lo puedes ver tú' : ''}`;
    try {
      // En el grupo va como !susurro: sale en el chat, pero cifrado solo para quien lo pidió
      if (subbot && !enGrupo) await sock.sendMessage(groupJid, { text: U.aPrefijo(texto), linkPreview: null }); // en los privados del subbot puede estar leyendo otra persona
      else await enviarEnlace(sock, groupJid, { solo: enGrupo && senderJid, texto, url, boton: '🎨 Abrir editor' });
    } catch (e) {
      Sitio.echar(perfil);
      console.error('[SCUSTOM] envío', e.message);
      return reply({ text: '❌ No pude enviarte el enlace. Prueba otra vez en un momento.' });
    }
  },
};
