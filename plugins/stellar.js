const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const subirArchivo = require('../lib/uploadimage');
const U = require('../lib/utils');
const { consultar, responder } = require('../lib/stellarwa');
const COMANDOS = require('../lib/stellarwa-comandos');

const CONFIG = 'stellar.json';
const nsfwActivo = () => U.loadJSON(CONFIG, { nsfw: false }).nsfw === true;

async function descargar(mensaje, tipo) {
  const stream = await downloadContentFromMessage(mensaje, tipo);
  const partes = [];
  for await (const chunk of stream) partes.push(chunk);
  return Buffer.concat(partes);
}

// Sube el archivo respondido o enviado con el comando y devuelve su URL pública, o null si no hay.
async function subirDelChat(msg, tipo) {
  const contexto = msg.message?.extendedTextMessage?.contextInfo;
  const origen = contexto?.quotedMessage || msg.message || {};
  const mensaje = origen[`${tipo}Message`];
  if (!mensaje) return null;
  const mime = (mensaje.mimetype || '').split(';')[0];
  const buffer = await descargar(mensaje, tipo);
  return subirArchivo(buffer, mime, mime.split('/')[1] || 'bin');
}

async function fotoDePerfil(sock, jid) {
  const url = await sock.profilePictureUrl(jid, 'image').catch(() => null);
  if (!url) throw new Error('no pude obtener la foto de perfil');
  return url;
}

function crearComando(c) {
  return {
    name: c.name,
    public: true,
    run: async ({ sock, msg, senderJid, groupJid, args, getTarget, reply }) => {
      if (c.mantenimiento) return reply({ text: `🛠️ *!${c.name}* está en mantenimiento por ahora.` });
      if (c.nsfw && !nsfwActivo()) return reply({ text: '🔞 Los comandos NSFW están desactivados. La dueña los activa con *!nsfw on*.' });

      const params = { ...c.extra };
      const texto = args.join(' ').trim();

      if (c.dosParams) {
        const [a, b] = texto.split('|').map(s => s.trim());
        if (!a || !b) return reply({ text: `Uso: *!${c.name} ${c.dosParams[0]} | ${c.dosParams[1]}*` });
        params[c.dosParams[0]] = a;
        params[c.dosParams[1]] = b;
      } else if (c.param) {
        if (!texto) return reply({ text: `Uso: *!${c.name} <texto>*` });
        const clave = c.paramUrl && /^https?:\/\//i.test(texto) ? c.paramUrl : c.param;
        params[clave] = texto;
      }

      if (c.media) {
        const url = await subirDelChat(msg, c.media);
        if (!url) return reply({ text: `Uso: responde a ${c.media === 'audio' ? 'un audio' : 'una imagen'} con *!${c.name}*.` });
        params[c.param] = url;
      }

      if (c.avatar) {
        params[c.avatar] = await subirDelChat(msg, 'image') || await fotoDePerfil(sock, getTarget() || senderJid);
      }

      if (c.avatares) {
        const propia = await fotoDePerfil(sock, senderJid);
        const objetivo = await fotoDePerfil(sock, getTarget() || senderJid);
        params[c.avatares[0]] = propia;
        params[c.avatares[1]] = objetivo;
      }

      if (c.grupo) {
        const meta = await sock.groupMetadata(groupJid).catch(() => null);
        params.guildName = meta?.subject || 'Grupo';
        params.guildIcon = await sock.profilePictureUrl(groupJid, 'image').catch(() => null);
        if (!params.guildIcon) return reply({ text: `❌ !${c.name}: no pude obtener la foto del grupo.` });
      }

      await reply({ text: '⏳ Procesando...' });
      try {
        const resultado = await consultar(c.ruta, params);
        await responder(reply, resultado);
      } catch (e) {
        console.error(`[STELLAR ${c.name}]`, e.message);
        await reply({ text: `❌ !${c.name} falló: ${e.message}` });
      }
    },
  };
}

const nsfw = {
  name: 'nsfw',
  public: false,
  run: async ({ senderJid, senderPn, args, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña del bot puede cambiar esto.' });
    const op = (args[0] || '').toLowerCase();
    const datos = U.loadJSON(CONFIG, { nsfw: false });
    if (op === 'on' || op === 'off') {
      datos.nsfw = op === 'on';
      U.saveJSON(CONFIG, datos);
      return reply({ text: `🔞 Comandos NSFW ${datos.nsfw ? 'activados' : 'desactivados'}.` });
    }
    return reply({ text: `🔞 Comandos NSFW: ${datos.nsfw ? 'activados' : 'desactivados'}. Usa *!nsfw on* u *!nsfw off*.` });
  },
};

module.exports = [nsfw, ...COMANDOS.map(crearComando)];
