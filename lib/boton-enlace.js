const U = require('./utils');

// Mensajes con el enlace a una página del bot: título, texto y un botón para abrirla.
const nodosBoton = () => [{
  tag: 'biz', attrs: {},
  content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }],
}];

const SOLO_TU = '🤫 Este mensaje solo lo puedes ver tú';
// La primera línea es el título, y el aviso de que nadie más lo ve va al pie
function contenido(texto, boton, url) {
  const [titulo, ...resto] = texto.replace(`\n${url}`, '').replace(SOLO_TU, '').trim().split('\n');
  return {
    interactiveMessage: {
      header: { title: U.aPrefijo(titulo.replace(/\*/g, '')), hasMediaAttachment: false },
      body: { text: U.aPrefijo(resto.join('\n').trim()) },
      ...(texto.includes(SOLO_TU) && { footer: { text: SOLO_TU } }),
      nativeFlowMessage: { buttons: [{ name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: boton, url }) }], messageParamsJson: '' },
    },
  };
}

// texto: el mensaje completo, con la url en su propia línea; con el botón, esa línea se quita.
// solo: a quién va dentro de un grupo, cifrado solo para esa persona. Sin `solo`, va al chat `jid`, que debe ser privado.
// Si no se puede con botón, sale con el enlace escrito, por el mismo camino. Si tampoco, lanza el error.
async function enviarEnlace(sock, jid, { solo, texto, url, boton }) {
  if (!solo && jid.endsWith('@g.us')) throw new Error('un enlace privado no puede ir a todo el grupo');
  const conBoton = contenido(texto, boton, url);
  try {
    if (solo) await U.relayPrivadoEnGrupo(sock, jid, solo, conBoton, nodosBoton());
    else await sock.relayMessage(jid, conBoton, { additionalNodes: nodosBoton() });
  } catch (e) {
    console.error('[BOTON-ENLACE] sin botón:', e.message);
    const text = U.aPrefijo(texto);
    if (solo) await U.relayPrivadoEnGrupo(sock, jid, solo, { extendedTextMessage: { text } });
    else await sock.sendMessage(jid, { text, linkPreview: null });
  }
}

module.exports = { enviarEnlace };
