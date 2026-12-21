const U = require('./utils');
const { sendArcade, listText } = require('@qadeer-xtech/rich/games');

// Minijuegos de palabras: "palabra revuelta" (unscramble) y "ahorcado". Cada grupo tiene como mucho una partida activa de cada tipo.
const ARCHIVO = 'minijuegos.json'; // { [groupJid]: { palabra: { [jid]: victorias }, ahorcado: { [jid]: victorias } } }
const ranking = U.loadJSON(ARCHIVO, {});
const partidas = new Map(); // `${groupJid}:${tipo}` -> estado

const TIEMPO_PALABRA_MS = 60 * 1000;
const TIEMPO_AHORCADO_MS = 5 * 60 * 1000;
const MAX_FALLOS = 6;

const PALABRAS = require('./palabras');

// Envía el estado del juego como tarjeta interactiva nativa (mismo motor que !arcade).
// Si el cliente no soporta la tarjeta, cae a texto plano.
async function enviarTarjeta(sock, groupJid, texto, juego = 'all') {
  try {
    await sendArcade(sock, groupJid, juego, { prefix: U.getPrefix() });
    if (botones.length) {
      await sock.sendMessage(groupJid, { text: listText(U.getPrefix()) }).catch(() => {});
    }
    return true;
  } catch (e) {
    console.error('[MINIJUEGOS-ARCADE]', e.message);
    await sock.sendMessage(groupJid, { text: texto }).catch(() => {});
    return false;
  }
}

// Quita tildes y pasa a minúsculas: así "otoño" acepta "otono" y viceversa.
const norm = (s) => U.normalizeText(String(s)).trim();

function ganar(groupJid, tipo, jid) {
  if (!ranking[groupJid]) ranking[groupJid] = {};
  if (!ranking[groupJid][tipo]) ranking[groupJid][tipo] = {};
  ranking[groupJid][tipo][jid] = (ranking[groupJid][tipo][jid] || 0) + 1;
  U.saveJSON(ARCHIVO, ranking);
}

function elegirPalabra() {
  return PALABRAS[Math.floor(Math.random() * PALABRAS.length)];
}

function revolver(palabra) {
  const letras = [...palabra];
  for (let intento = 0; intento < 20; intento++) {
    for (let i = letras.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [letras[i], letras[j]] = [letras[j], letras[i]];
    }
    if (letras.join('') !== palabra) break;
  }
  return letras.join(' ');
}

function terminar(groupJid, tipo) {
  const clave = `${groupJid}:${tipo}`;
  const estado = partidas.get(clave);
  if (estado) clearTimeout(estado.timeout);
  partidas.delete(clave);
  return estado;
}

function activa(groupJid, tipo) {
  return partidas.has(`${groupJid}:${tipo}`);
}

function topDe(groupJid, tipo) {
  const datos = ranking[groupJid]?.[tipo] || {};
  return Object.entries(datos).sort((a, b) => b[1] - a[1]).slice(0, 10);
}

async function iniciarPalabra(sock, groupJid) {
  const palabra = elegirPalabra();
  const texto = `🔀 *Palabra revuelta*\n\nOrdena las letras: *${revolver(palabra)}*\n\n_Responde a este mensaje con la palabra. El primero que acierte gana._\n⏱️ Tienes 60 s.`;
  const sent = await sock.sendMessage(groupJid, { text: texto });
  await enviarTarjeta(sock, groupJid, texto, 'palabra');
  const estado = { tipo: 'palabra', palabra, messageId: sent.key.id };
  estado.timeout = setTimeout(() => {
    const cur = partidas.get(`${groupJid}:palabra`);
    if (cur?.messageId !== estado.messageId) return;
    partidas.delete(`${groupJid}:palabra`);
    sock.sendMessage(groupJid, { text: `⏱️ Se acabó el tiempo. La palabra era *${palabra}*.` }).catch(() => {});
  }, TIEMPO_PALABRA_MS);
  partidas.set(`${groupJid}:palabra`, estado);
}

async function iniciarAhorcado(sock, groupJid) {
  const palabra = elegirPalabra();
  const estado = { tipo: 'ahorcado', palabra, adivinadas: new Set(), fallos: [] };
  estado.timeout = setTimeout(() => {
    if (partidas.get(`${groupJid}:ahorcado`) !== estado) return;
    partidas.delete(`${groupJid}:ahorcado`);
    sock.sendMessage(groupJid, { text: `⌛ Se acabó el tiempo. La palabra era *${palabra}*.` }).catch(() => {});
  }, TIEMPO_AHORCADO_MS);
  partidas.set(`${groupJid}:ahorcado`, estado);
  const texto = textoAhorcado(estado, 'Escribe una letra (o la palabra completa) para adivinar.');
  await sock.sendMessage(groupJid, { text: texto });
  await enviarTarjeta(sock, groupJid, texto, 'ahorcado');
}

const DIBUJO = ['', '😵', '😵 ✖', '😵 ✖ ✖', '😵 ✖ ✖ ✖', '😵 ✖ ✖ ✖ ✖', '💀'];

function textoAhorcado(estado, aviso) {
  const oculta = [...estado.palabra].map(c => (estado.adivinadas.has(norm(c)) ? c : '_')).join(' ');
  const fallos = estado.fallos.length ? estado.fallos.join(', ') : 'ninguno';
  return `🪢 *Ahorcado*\n\n${DIBUJO[estado.fallos.length]}\n\n*${oculta}*\n\nFallos (${estado.fallos.length}/${MAX_FALLOS}): ${fallos}\n\n${aviso}`;
}

// Gestiona un mensaje de texto: devuelve true si fue consumido por una partida.
async function procesarPalabra(sock, groupJid, senderJid, msg, text) {
  const estado = partidas.get(`${groupJid}:palabra`);
  if (!estado) return false;
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.stanzaId || ctx.stanzaId !== estado.messageId) return false;
  if (norm(text) !== norm(estado.palabra)) return false;
  terminar(groupJid, 'palabra');
  ganar(groupJid, 'palabra', senderJid);
  await sock.sendMessage(groupJid, {
    text: `✅ ¡@${U.userNum(senderJid)} acertó! La palabra era *${estado.palabra}*.\n🏆 Victorias: ${ranking[groupJid].palabra[senderJid]}`,
    mentions: [senderJid],
  }, { quoted: msg });
  return true;
}

async function procesarAhorcado(sock, groupJid, senderJid, msg, text) {
  const estado = partidas.get(`${groupJid}:ahorcado`);
  if (!estado || U.esComando(text)) return false;
  // Solo cuenta un mensaje de una sola palabra; las frases se ignoran.
  if (/\s/.test(String(text).trim())) return false;
  const t = norm(text);
  const esLetra = /^[a-z]$/.test(t);
  const esPalabra = t.length > 1 && t === norm(estado.palabra);
  if (!esLetra && !esPalabra) return false;

  if (esPalabra) {
    terminar(groupJid, 'ahorcado');
    ganar(groupJid, 'ahorcado', senderJid);
    await sock.sendMessage(groupJid, {
      text: `🎉 ¡@${U.userNum(senderJid)} adivinó la palabra *${estado.palabra}*!\n🏆 Victorias: ${ranking[groupJid].ahorcado[senderJid]}`,
      mentions: [senderJid],
    }, { quoted: msg });
    return true;
  }

  if (estado.adivinadas.has(t) || estado.fallos.includes(t)) return true;
  // Compara letras sin tilde: "ó" y "o" cuentan como la misma letra.
  const letrasPalabra = [...norm(estado.palabra)];
  if (letrasPalabra.includes(t)) {
    estado.adivinadas.add(t);
  } else {
    estado.fallos.push(t);
  }

  if (letrasPalabra.every(l => estado.adivinadas.has(l))) {
    terminar(groupJid, 'ahorcado');
    ganar(groupJid, 'ahorcado', senderJid);
    await sock.sendMessage(groupJid, {
      text: `🎉 ¡@${U.userNum(senderJid)} completó la palabra *${estado.palabra}*!\n🏆 Victorias: ${ranking[groupJid].ahorcado[senderJid]}`,
      mentions: [senderJid],
    }, { quoted: msg });
    return true;
  }
  if (estado.fallos.length >= MAX_FALLOS) {
    terminar(groupJid, 'ahorcado');
    await sock.sendMessage(groupJid, { text: `${DIBUJO[MAX_FALLOS]}\n\n💀 Perdieron. La palabra era *${estado.palabra}*.` });
    return true;
  }
  const aviso = letrasPalabra.includes(t) ? `✅ La *${t}* está en la palabra.` : `❌ La *${t}* no está.`;
  const texto = textoAhorcado(estado, aviso);
  await sock.sendMessage(groupJid, { text: texto }, { quoted: msg });
  await enviarTarjeta(sock, groupJid, texto, 'ahorcado');
  return true;
}

// Handler pasivo: lo llama index.js con cada mensaje de texto.
async function checkAnswer(sock, groupJid, senderJid, msg, text) {
  if (!text) return false;
  if (await procesarPalabra(sock, groupJid, senderJid, msg, text)) return true;
  return procesarAhorcado(sock, groupJid, senderJid, msg, text);
}

function textoRanking(groupJid, tipo, titulo) {
  const top = topDe(groupJid, tipo);
  if (!top.length) return { text: `${titulo}\n\nNadie ha ganado todavía en este grupo.` };
  const medallas = ['🥇', '🥈', '🥉'];
  const lineas = top.map(([jid, w], i) => `${medallas[i] || `${i + 1}.`} @${U.userNum(jid)}: ${w} ${w === 1 ? 'victoria' : 'victorias'}`);
  return { text: `${titulo}\n\n${lineas.join('\n')}`, mentions: top.map(([jid]) => jid) };
}

module.exports = {
  activa, terminar, iniciarPalabra, iniciarAhorcado, checkAnswer, textoRanking,
};
