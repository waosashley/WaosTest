// Baileys solo sabe presentarse como navegador o como Android normal. Para vincular una cuenta de WhatsApp Business como teléfono
// hace falta SMB_ANDROID: se añade a su archivo antes de cargarlo, porque una reinstalación de dependencias lo deja como venía.
// Solo afecta a las conexiones cuyo navegador lleve «business». Si Baileys cambia y no se reconoce el archivo, no se toca nada.
const fs = require('fs');
const path = require('path');

const MARCA = 'biz-patch';
const ARCHIVO = path.join(__dirname, '..', 'node_modules', '@whiskeysockets', 'baileys', 'lib', 'Utils', 'validate-connection.js');
const CAMBIOS = [
  ["platform: config.browser[1].toLocaleLowerCase().includes('android')\n",
    `platform: config.browser[1].toLocaleLowerCase().includes('business') /*${MARCA}*/\n            ? proto.ClientPayload.UserAgent.Platform.SMB_ANDROID\n            : config.browser[1].toLocaleLowerCase().includes('android')\n`],
  ["if (platformType === 'ANDROID') {", `if (platformType.includes('ANDROID')) { /*${MARCA}*/`],
];

// Devuelve el texto con los cambios, el mismo si ya los tenía, o null si no reconoce el archivo
function parchear(texto) {
  if (texto.includes(MARCA)) return texto;
  if (CAMBIOS.some(([de]) => texto.split(de).length !== 2)) return null;
  return CAMBIOS.reduce((t, [de, a]) => t.replace(de, () => a), texto);
}

let listo = false;
function aplicar(archivo = ARCHIVO) {
  listo = false;
  try {
    const texto = fs.readFileSync(archivo, 'utf8');
    const nuevo = parchear(texto);
    if (nuevo === null) console.warn('[BUSINESS] Baileys cambió: !code business no está disponible.');
    else {
      if (nuevo !== texto) {
        // Se escribe aparte y se renombra, para no dejar la librería a medias si algo falla
        fs.writeFileSync(`${archivo}.tmp`, nuevo);
        fs.renameSync(`${archivo}.tmp`, archivo);
      }
      listo = true;
    }
  } catch (e) { console.warn('[BUSINESS]', e.message); }
  return listo;
}

module.exports = { aplicar, parchear, disponible: () => listo };
