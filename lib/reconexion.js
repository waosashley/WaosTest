const { DisconnectReason } = require('@whiskeysockets/baileys');

const ESPERA_BASE_MS = 2000;
const ESPERA_MAXIMA_MS = 5 * 60 * 1000;

// Cierres en los que insistir no sirve o empeora las cosas. La sesión no se borra.
const MOTIVOS_SIN_REINTENTO = {
  [DisconnectReason.forbidden]: 'WhatsApp rechazó la cuenta (403): puede estar bloqueada o restringida. Revísala en el teléfono antes de volver a conectar',
  [DisconnectReason.connectionReplaced]: 'otra conexión está usando esta misma sesión (440). Cierra la otra instancia del bot antes de volver a conectar',
};

// Espera antes del intento indicado (0 = primero): 2 s, 4 s, 8 s... hasta 5 min, con ±20 % al azar
function calcularEspera(intento, azar = Math.random) {
  const base = Math.min(ESPERA_BASE_MS * 2 ** intento, ESPERA_MAXIMA_MS);
  return Math.min(Math.round(base * (0.8 + azar() * 0.4)), ESPERA_MAXIMA_MS);
}

// Controla los reintentos de un socket. Solo hay un temporizador pendiente a la vez.
function crearReconexion({ conectar, etiqueta, azar = Math.random }) {
  let intentos = 0;
  let temporizador = null;
  let reinicioInmediato = false;
  let turno = 0; // cambia al cancelar, para que un intento ya en marcha no programe otro

  function programar(inmediato = false) {
    if (temporizador) return;
    const espera = inmediato ? 0 : calcularEspera(intentos++, azar);
    if (!inmediato) console.log(`${etiqueta} reconectando en ${(espera / 1000).toFixed(1)} s (intento ${intentos})`);
    const miTurno = turno;
    temporizador = setTimeout(async () => {
      temporizador = null;
      try { await conectar(); }
      catch (e) {
        console.error(`${etiqueta} falló la reconexión:`, e.message);
        if (miTurno === turno) programar();
      }
    }, espera);
  }

  function reiniciar() {
    intentos = 0;
    reinicioInmediato = false;
  }

  function cancelar() {
    turno++;
    clearTimeout(temporizador);
    temporizador = null;
    reiniciar();
  }

  // Decide qué hacer tras un cierre (loggedOut lo trata antes cada socket). Devuelve true si se va a reconectar.
  function alCerrar(codigo) {
    if (MOTIVOS_SIN_REINTENTO[codigo]) {
      cancelar();
      console.error(`⛔ ${etiqueta} no se reconecta: ${MOTIVOS_SIN_REINTENTO[codigo]}. La sesión se conserva.`);
      return false;
    }
    // 515 es normal tras vincular; si se repite sin llegar a abrir, se trata como un fallo más
    const inmediato = codigo === DisconnectReason.restartRequired && !reinicioInmediato;
    if (inmediato) reinicioInmediato = true;
    programar(inmediato);
    return true;
  }

  return { alAbrir: reiniciar, alCerrar, programar, cancelar };
}

module.exports = { crearReconexion, calcularEspera, ESPERA_MAXIMA_MS };
