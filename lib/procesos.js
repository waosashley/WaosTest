let siguiente = 1;
const activos = new Map();

// Registra un proceso en curso. progreso es un porcentaje (0-100) o null si no se puede medir.
function iniciar(tipo, { grupo = null, usuario = null, detalle = '' } = {}) {
  const id = siguiente++;
  const proceso = { id, tipo, grupo, usuario, detalle, progreso: null, inicio: Date.now(), cancelado: false, alCancelar: [] };
  activos.set(id, proceso);
  return {
    actualizar(progreso, nuevoDetalle) {
      if (progreso !== undefined) proceso.progreso = progreso === null ? null : Math.max(0, Math.min(100, Math.round(progreso)));
      if (nuevoDetalle !== undefined) proceso.detalle = nuevoDetalle;
    },
    // Callback que se ejecuta si el proceso se cancela (p. ej. matar ffmpeg)
    alCancelar(fn) {
      proceso.alCancelar.push(fn);
    },
    // Lanza error si el proceso fue cancelado; úsalo entre pasos
    verificar() {
      if (proceso.cancelado) throw new Error('cancelado');
    },
    get cancelado() {
      return proceso.cancelado;
    },
    terminar() {
      activos.delete(id);
    },
  };
}

// Mantiene el proceso registrado mientras dura fn(handle), aunque falle
async function seguir(tipo, datos, fn) {
  const handle = iniciar(tipo, datos);
  try {
    return await fn(handle);
  } finally {
    handle.terminar();
  }
}

function listar() {
  return [...activos.values()];
}

// Marca un proceso como cancelado y ejecuta sus callbacks; false si no existe
function cancelar(id) {
  const proceso = activos.get(id);
  if (!proceso) return false;
  proceso.cancelado = true;
  for (const fn of proceso.alCancelar) {
    try { fn(); } catch (e) { console.error('[PROCESOS] cancelar', e.message); }
  }
  return true;
}

function cancelarTodos() {
  let n = 0;
  for (const id of [...activos.keys()]) if (cancelar(id)) n++;
  return n;
}

module.exports = { iniciar, seguir, listar, cancelar, cancelarTodos };
