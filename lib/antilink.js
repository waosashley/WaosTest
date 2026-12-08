const U = require('./utils');

// Estado por grupo: { [groupJid]: { enabled: boolean, allowed: [número] } }. Apagado por defecto.
const grupos = U.loadJSON('antilink.json', {});

// Dominios de países (2 letras) sin palabras comunes del español/inglés que darían falsos positivos
const TLD_PAIS = 'ac|ad|ae|af|ag|ai|al|ao|aq|ar|ax|az|ba|bb|bd|bf|bg|bh|bi|bj|bn|bo|br|bs|bt|bw|by|bz|ca|cc|cd|cf|cg|ch|ci|ck|cl|cm|cn|co|cr|cu|cv|cw|cx|cy|cz|dj|dk|dm|dz|ec|ee|eg|er|es|et|eu|fi|fj|fk|fm|fo|fr|ga|gd|ge|gf|gg|gh|gi|gl|gm|gn|gp|gq|gr|gs|gt|gu|gw|gy|hk|hm|hn|hr|ht|hu|id|ie|il|im|io|iq|ir|je|jm|jo|jp|ke|kg|kh|ki|km|kn|kp|kr|kw|ky|kz|lb|lc|li|lk|lr|ls|lt|lu|lv|ly|ma|mc|md|mg|mh|mk|ml|mm|mn|mo|mp|mq|mr|ms|mt|mu|mv|mw|mx|my|mz|na|nc|ne|nf|ng|ni|nl|nr|nu|nz|om|pa|pe|pf|pg|ph|pk|pl|pm|pn|pr|ps|pt|pw|py|qa|re|ro|rs|ru|rw|sa|sb|sc|sd|se|sg|sh|si|sk|sl|sm|sn|sr|ss|st|su|sv|sx|sy|sz|tc|td|tf|tg|th|tj|tk|tl|tm|tn|tr|tt|tv|tw|tz|ua|ug|uk|uy|uz|va|vc|ve|vg|vi|vn|vu|wf|ws|ye|yt|za|zm|zw';
// Genéricos y extensiones que usa el spam (xyz, top, click, bet, etc.)
const TLD_GENERICO = 'com|net|org|info|biz|mobi|pro|app|dev|io|gg|link|online|site|xyz|top|club|shop|store|click|live|win|bet|casino|loan|download|review|stream|work|zip|icu|buzz|fun|space|rest|quest|sbs|cyou|monster|lol|vip|cfd|sbs|best|one|today|tech|digital|website|news|game|games|cash|money|sale|deals|promo|racing|men|party|trade|date|faith|accountant|bid|webcam|porn|sex|xxx';
const TLD = `(?:${TLD_GENERICO}|${TLD_PAIS})`;

// Enlace = esquema (http/https, o hxxp por ofuscación), www., invitación de WhatsApp, o dominio con extensión conocida
const REGEX_LINK = new RegExp(
  `(?:https?|hxxps?):\\/\\/\\S+|www\\.\\S+|chat\\.whatsapp\\.com\\/\\S+|\\bt\\.me\\/\\S+|\\b(?:[a-z0-9-]+\\.)+${TLD}(?![a-z0-9-])(?:[\\/?#]\\S*)?`,
  'i'
);

function estado(groupJid) {
  return grupos[groupJid] || { enabled: false, allowed: [] };
}

function guardar(groupJid, cambios) {
  grupos[groupJid] = { ...estado(groupJid), ...cambios };
  U.saveJSON('antilink.json', grupos);
}

function tieneLink(texto) {
  return REGEX_LINK.test(texto || '');
}

function estaPermitido(groupJid, ...jids) {
  const numeros = estado(groupJid).allowed;
  return jids.some(j => j && numeros.includes(U.userNum(j)));
}

function permitir(groupJid, numeros) {
  const actual = estado(groupJid).allowed;
  guardar(groupJid, { allowed: [...new Set([...actual, ...numeros])] });
}

function quitar(groupJid, numeros) {
  guardar(groupJid, { allowed: estado(groupJid).allowed.filter(n => !numeros.includes(n)) });
}

module.exports = { estado, guardar, tieneLink, estaPermitido, permitir, quitar };
