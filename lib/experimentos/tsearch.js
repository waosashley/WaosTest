// !tsearch con el conversor de !lottie: los .tgs salen a 512x512 y hasta 30 fps, en vez de 256x256 y 15.
const { crearBusqueda } = require('../../plugins/tsearch');
const { prepararSticker } = require('../telegram-sticker');
const { lottieAWebp } = require('../lottie');

const MAX_ANIMADO = 500 * 1024; // límite de WhatsApp para cada sticker animado de un pack
const MAX_PACK = 15 * 1024 * 1024;

// En packs grandes cada sticker pesa menos, para que el pack entero se pueda enviar.
const limite = total => Math.min(MAX_ANIMADO, Math.floor(MAX_PACK / Math.min(total, 60)));

async function preparar(sticker, signal, total, maxBytes = limite(total)) {
  let listo = false;
  try {
    const preparado = await prepararSticker(sticker, signal, async tgs => {
      const webp = await lottieAWebp(tgs, { maxBytes, signal });
      listo = true;
      return webp;
    });
    return { ...preparado, listo };
  } catch (e) {
    if (signal.aborted) throw e;
    // Si no cabe o tarda demasiado, mejor la versión ligera que perder el sticker.
    console.warn('[TEST TSEARCH] uso el conversor ligero:', e.message);
    return prepararSticker(sticker, signal);
  }
}

const buscar = crearBusqueda({ comando: 'test tsearch', preparar });

// Sin esperar al resultado: un pack tarda, y el chat debe seguir atendiendo otros comandos.
module.exports = Object.assign(ctx => { buscar(ctx).catch(e => console.error('[TEST TSEARCH]', e.message)); }, { preparar });
