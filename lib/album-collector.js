// Colector de álbumes nativos de WhatsApp: las imágenes que llegan juntas (MEDIA_ALBUM) se
// reunen por su parentMessageKey y, al completarse (o al expirar el plazo), se entregan juntas.
const PLAZO_MS = 45 * 1000, MAX_POR_ALBUM = 10;

// parentKey.id → { chat, esperados, bufers: [], timer, resolver }
const abiertos = new Map();

// Devuelve la clave de álbum de un mensaje (o null si no es parte de uno)
function claveAlbum(msg) {
  const assoc = msg.message?.messageContextInfo?.messageAssociation;
  return assoc?.associationType === 1 /* MEDIA_ALBUM */ && assoc.parentMessageKey?.id ? assoc.parentMessageKey.id : null;
}

// ver un upsert entrante: true si el mensaje era parte de un álbum (consumido)
function ver(msg, chat, bajarImagen) {
  const idPadre = claveAlbum(msg);
  // el PADRE (el mensaje con albumMessage) abre la expectativa
  const padre = msg.message?.albumMessage;
  if (padre && !idPadre) {
    const esperados = (padre.expectedImageCount || 0) + (padre.expectedVideoCount || 0);
    if (esperados > 1) abrir(msg.key.id, chat, esperados);
    return false;
  }
  if (!idPadre) return false;
  const abierto = abiertos.get(idPadre) || abrir(idPadre, chat, 1);
  if (abierto.chat !== chat) return false;
  (async () => {
    try {
      const media = msg.message?.imageMessage || msg.message?.viewOnceMessageV2?.message?.imageMessage || msg.message?.ephemeralMessage?.message?.imageMessage;
      const buffer = media && bajarImagen ? await bajarImagen(media) : null;
      if (buffer?.length) {
        abierto.bufers.push(buffer);
        if (abierto.bufers.length >= Math.min(MAX_POR_ALBUM, abierto.esperados)) cerrar(idPadre);
      }
    } catch (e) { console.error('[ALBUM-BAJA]', e.message); }
  })();
  return true;
}

function abrir(id, chat, esperados) {
  const abierto = { chat, esperados: Math.min(esperados, MAX_POR_ALBUM), bufers: [], resolver: null };
  abierto.promesa = new Promise(resolve => { abierto.resolver = resolve; });
  abierto.timer = setTimeout(() => cerrar(id), PLAZO_MS).unref();
  abiertos.set(id, abierto);
  return abierto;
}

function cerrar(id) {
  const abierto = abiertos.get(id);
  if (!abierto) return;
  abiertos.delete(id);
  clearTimeout(abierto.timer);
  abierto.resolver(abierto.bufers);
}

// Espera las imágenes de un álbum ya visto: Promise<Buffer[]>
function esperar(id) {
  return abiertos.get(id)?.promesa || Promise.resolve(null);
}

module.exports = { ver, esperar, claveAlbum };
