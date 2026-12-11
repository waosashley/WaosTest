const A = require('../lib/audiosticker');
const UltimoSticker = require('../lib/ultimosticker');

// TEMPORAL (diagnóstico): muestra la estructura del último sticker enviado directo al grupo.
module.exports = {
  name: 'this',
  public: true,
  run: async ({ groupJid, reply }) => {
    const u = UltimoSticker.obtener(groupJid);
    if (!u) return reply({ text: 'No hay ningún sticker reciente en este grupo.' });
    console.error('[THIS-ESQUEMA]', JSON.stringify(A.esquema(u.mensaje)));
    const audio = !!A.buscarAudioProfundo(u.mensaje);
    return reply({ text: `Último sticker directo (hace ${Math.round((Date.now() - u.ts) / 1000)} s). Audio detectado: ${audio ? 'sí' : 'no'}. Revisa el log [THIS-ESQUEMA].` });
  },
};
