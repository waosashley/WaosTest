const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const ff = require('../lib/ffmpeg');
const Sitio = require('../lib/videoweb-sitio');

const MAX_BYTES = 200 * 1024 * 1024;
const NOMBRES = { video: 'Video de WhatsApp', audio: 'Audio de WhatsApp', image: 'Foto de WhatsApp', sticker: 'Sticker', document: 'Archivo' };

// Editor de video en una página. Responder a un video, foto o audio es opcional: también se suben desde la página.
module.exports = {
  name: 'videoeditor',
  aliases: ['ve'],
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, reply, subbot }) => {
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    if (!ff.FFMPEG) return responder('❌ ffmpeg no está instalado en el servidor.');
    const citado = U.getQuotedMedia(msg);
    const sirve = citado && (citado.type !== 'document' || /^(video|audio|image)\//.test(citado.media.mimetype || ''));
    if (sirve && Number(citado.media.fileLength) > MAX_BYTES) return responder('⚠️ Ese archivo es demasiado grande (máximo 200 MB).');
    const ids = await Sitio.identificar([senderJid, senderPn], sock);
    if (!ids.length) return responder('⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.');
    if (!Sitio.rapido()) await responder('⏳ Preparando el editor, puede tardar un minuto…');
    const enGrupo = groupJid.endsWith('@g.us');
    let abierto;
    try {
      const grupo = enGrupo ? { id: groupJid, nombre: (await sock.groupMetadata(groupJid).catch(() => null))?.subject || 'este grupo' } : null;
      abierto = await Sitio.enlace({ ids, jid: senderJid, grupo, subbot: !!subbot });
      const texto = `🎬 *Tu editor de video*\n${abierto.url}\n\n${sirve ? '📎 Lo que respondiste ya te espera dentro.' : '📎 Sube tus videos, fotos y canciones desde la página.'}\nAl terminar puedes descargarlo${enGrupo ? ', enviarlo a este grupo' : ''} o recibirlo en privado.\n\n⏱️ El enlace sirve una sola vez y caduca en 10 minutos. Tu proyecto se guarda 2 horas: si sales, escribe !videoeditor y sigues donde ibas.\n⚠️ No lo reenvíes: quien lo abra puede ver tus archivos.${enGrupo ? '\n\n🤫 Este mensaje solo lo puedes ver tú' : ''}`;
      // En el grupo va como !susurro: sale en el chat, pero cifrado solo para quien lo pidió
      // En los privados del subbot puede estar leyendo otra persona: ahí se responde como siempre (y el subbot lo calla)
      if (subbot && !enGrupo) await responder(texto);
      else await enviarEnlace(sock, groupJid, { solo: enGrupo && senderJid, texto, url: abierto.url, boton: '🎬 Abrir editor' });
    } catch (e) {
      if (abierto) Sitio.echar(abierto.quien);
      console.error('[VIDEOEDITOR]', e.message);
      return responder('❌ No se pudo abrir el editor. Prueba otra vez en un momento.');
    }
    if (sirve) await Sitio.traer(abierto.quien, f => U.downloadMediaTo(citado.media, citado.type, f), citado.media.fileName || NOMBRES[citado.type]);
  },
};
