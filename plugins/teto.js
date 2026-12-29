const U = require('../lib/utils');
const ff = require('../lib/ffmpeg');
const teto = require('../lib/teto');
const { hayClave } = require('../lib/fishaudio');
const { registrar, vozFish, aOgg, MAX_FISH } = require('../lib/voz-fish');
const { separarEmocion, interpretar } = require('../lib/teto-emocion');

const VOZ_FISH = '42f70c38fa054b65a6baecd4f817d696'; // "Kasane Teto", voz pública de fish.audio

// Voz UTAU, generada en el servidor.
const vozLocal = lectura => aOgg(['-f', 's16le', '-ar', String(teto.SR), '-ac', '1'], stdin => teto.hablar(lectura, stdin));

// La voz local no tiene límite de texto, pero va de una en una: varios textos enormes a la vez saturarían el servidor.
let turno = Promise.resolve();

module.exports = registrar({
  name: 'teto',
  nombre: 'Kasane Teto',
  origen: 'cantante virtual de UTAU',
  contexto: 'Quimera de 31 años con dos coletas rojas en forma de taladro. Nació en 2008 como una broma del Día de los Inocentes japonés y acabó siendo famosa de verdad. Traviesa, burlona y orgullosa, aunque en el fondo cariñosa. Adora las baguettes.',
  voz: VOZ_FISH,
  public: true,
  ownersSiempre: true,
  run: async ({ sock, groupJid, msg, args, reply }) => {
    const { emocion, texto } = separarEmocion(args.join(' '));
    if (!texto) {
      return reply({ text: U.aPrefijo('Uso: *!teto <texto>*\nLa IA elige la emoción, o la eliges tú: *!teto (triste) <texto>*\nEmociones: feliz, triste, sorprendida, asustada, enojada, normal') });
    }
    if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
    try {
      // Con la emoción escrita a mano no se consulta a la IA.
      const lectura = emocion ? { emocion, texto } : await interpretar(texto);
      // Si Fish Audio falla o el texto es muy largo, lee la voz local.
      let audio = null;
      if (hayClave() && lectura.texto.length <= MAX_FISH && /[\p{L}\p{N}]/u.test(texto)) {
        audio = await vozFish(lectura, VOZ_FISH).catch(e => { console.error('[TETO] Fish Audio falló, uso la voz local:', e.message); return null; });
      }
      if (!audio) {
        const mio = turno.then(() => vozLocal(lectura));
        turno = mio.catch(() => {});
        audio = await mio;
      }
      if (!audio) return reply({ text: '⚠️ Teto no encontró nada que leer en ese texto.' });
      await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
    } catch (e) {
      console.error('[TETO]', e);
      await reply({ text: `❌ No pude generar la voz de Teto. (${e.message})` });
    }
  },
});
