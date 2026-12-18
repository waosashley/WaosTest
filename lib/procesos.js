let siguiente = 1;
const activos = new Map();

// Registra un proceso en curso. progreso es un porcentaje (0-100) o null si no se puede medir.
function iniciar(tipo, { grupo = null, usuario = null, detalle = '' } = {}) {
  const id = siguiente++;
  const proceso = { id, tipo, grupo, usuario, detalle, progreso: null, inicio: Date.now() };
  activos.set(id, proceso);
  return {
    actualizar(progreso, nuevoDetalle) {
      if (progreso !== undefined) proceso.progreso = progreso === null ? null : Math.max(0, Math.min(100, Math.round(progreso)));
      if (nuevoDetalle !== undefined) proceso.detalle = nuevoDetalle;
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

module.exports = { iniciar, seguir, listar };
