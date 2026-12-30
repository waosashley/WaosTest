const ESPERA_MS = 1000;
const FALLO = /^❌/;

function reaccionar(sock, chat, key, texto) {
  return sock.sendMessage(chat, { react: { text: texto, key } }).catch(() => {});
}

// Reacciona al comando: ⏳ si tarda más de un segundo; al terminar, ✅ o ❌ (error o respuesta que empieza por ❌).
// Los comandos silenciosos no reaccionan.
function seguimiento(sock, chat, key, silencioso = false, citado = undefined) {
  let fallo = false;
  const marcarFallo = texto => { if (typeof texto === 'string' && FALLO.test(texto)) fallo = true; };
  // Si el comando reventó sin haber dicho nada, el chat se entera con un texto (sin detalles internos)
  const avisar = async command => {
    if (fallo) return;
    fallo = true;
    await sock.sendMessage(chat, { text: `❌ Algo falló con *${command}*. Inténtalo otra vez en un momento.` }, citado ? { quoted: citado } : {})
      .catch(e => console.error('[AVISO-FALLO]', command, e.message));
  };
  if (silencioso) return { marcarFallo, avisar, terminar: async () => {} };
  let cadena = Promise.resolve();
  const timer = setTimeout(() => { cadena = reaccionar(sock, chat, key, '⏳'); }, ESPERA_MS);
  return {
    marcarFallo,
    avisar,
    terminar: async huboError => {
      clearTimeout(timer);
      await cadena;
      await reaccionar(sock, chat, key, huboError || fallo ? '❌' : '✅');
    },
  };
}

module.exports = { seguimiento };
