const ESPERA_MS = 1000;
const FALLO = /^❌/;

function reaccionar(sock, chat, key, texto) {
  return sock.sendMessage(chat, { react: { text: texto, key } }).catch(() => {});
}

// Reacciona al comando: ⏳ si tarda más de un segundo; al terminar, ✅ o ❌ (error o respuesta que empieza por ❌).
// Los comandos silenciosos no reaccionan.
function seguimiento(sock, chat, key, silencioso = false) {
  if (silencioso) return { marcarFallo: () => {}, terminar: async () => {} };
  let fallo = false;
  let cadena = Promise.resolve();
  const timer = setTimeout(() => { cadena = reaccionar(sock, chat, key, '⏳'); }, ESPERA_MS);
  return {
    marcarFallo: texto => { if (typeof texto === 'string' && FALLO.test(texto)) fallo = true; },
    terminar: async huboError => {
      clearTimeout(timer);
      await cadena;
      await reaccionar(sock, chat, key, huboError || fallo ? '❌' : '✅');
    },
  };
}

module.exports = { seguimiento };
