const U = require('../lib/utils');
const Perfiles = require('../lib/scustom-perfiles');
const Sitio = require('../lib/scustom-sitio');

// Editor web de stickers propios, para todo el mundo. El enlace solo lo ve quien lo pide y entra directamente en el perfil de quien lo pide.
module.exports = {
  name: 'stickercustom',
  aliases: ['scustom'],
  public: true,
  privado: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, args, reply, senderJid, senderPn, sockPrincipal }) => {
    const ids = await Perfiles.identidades([senderJid, senderPn], sockPrincipal, sock);
    const orden = (args[0] || '').toLowerCase();
    if (orden && orden !== 'salir') {
      return reply({ text: '🎨 *!scustom* ahora es un editor web: ahí creas, editas y borras tus stickers.\nEscribe solo *!scustom* y te mando tu enlace; solo lo verás tú.' });
    }
    const perfil = Perfiles.registrar(ids, msg.pushName);
    if (!perfil) return reply({ text: '⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.' });
    if (orden === 'salir') {
      return reply({ text: Sitio.echar(perfil) ? '🔒 Cerré tu editor. El enlace ya no funciona.' : 'ℹ️ No tenías el editor abierto.' });
    }
    if (!Perfiles.activo(perfil)) return reply({ text: '🚫 No puedes usar el editor de stickers.' });

    if (!Sitio.abierto()) await reply({ text: '⏳ Preparando el editor, puede tardar un minuto…' });
    let url;
    try { url = await Sitio.enlace(perfil); }
    catch (e) {
      console.error('[SCUSTOM]', e.message);
      return reply({ text: '❌ No se pudo abrir el editor. Prueba otra vez en un momento.' });
    }
    const enGrupo = groupJid.endsWith('@g.us');
    const texto = U.aPrefijo(
      `🎨 *Tu editor de stickers*\n${url}\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. Cuando quieras volver a editar, escribe !scustom${enGrupo ? ' en el grupo' : ''} y te llega otro.\n⚠️ No lo reenvíes: quien lo abra puede cambiar tus stickers.${enGrupo ? '\n\n🤫 Este mensaje solo lo puedes ver tú' : ''}`,
    );
    try {
      // En el grupo va como !susurro: sale en el chat, pero cifrado solo para quien lo pidió
      if (enGrupo) await U.relayPrivadoEnGrupo(sock, groupJid, senderJid, { extendedTextMessage: { text: texto } });
      else await sock.sendMessage(groupJid, { text: texto, linkPreview: null });
    } catch (e) {
      Sitio.echar(perfil);
      console.error('[SCUSTOM] envío', e.message);
      return reply({ text: '❌ No pude enviarte el enlace. Prueba otra vez en un momento.' });
    }
  },
};
