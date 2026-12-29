// Avisos de !miembrosfb: al acercarse a un número cerrado de miembros (1000, 2000… 21000) y al llegar a él.
const PASO = 1000;
const CERCA = 100; // cuántos faltan para decir que ya casi

const siguiente = n => (Math.floor(n / PASO) + 1) * PASO;
const cerrado = n => n.toLocaleString('es-ES');
const textoCerca = meta => `📈 Nos estamos acercando a los *${cerrado(meta)}*`;
const textoLlegada = meta => `🎉 Felicitaciones, llegamos a los *${cerrado(meta)}* en la comunidad`;
const nueva = (grupo, n) => ({ grupo, meta: siguiente(n), cerca: 0 });
const casi = n => (siguiente(n) - n <= CERCA ? siguiente(n) : 0);

// cfg: { grupo, meta: la que viene, cerca: la última de la que se dijo que ya casi }. Cada meta se anuncia una vez, aunque el
// número suba y baje. → { cfg, texto }, con texto null si no hay nada que decir
function revisar(cfg, grupo, n) {
  // Recién activado, se cambió el grupo de Facebook, o la meta se pasó con los avisos apagados (no se felicita tarde)
  if (cfg.grupo !== grupo || (cfg.pausa && n >= cfg.meta)) cfg = nueva(grupo, n);
  else if (cfg.pausa) cfg = { grupo, meta: cfg.meta, cerca: cfg.cerca };
  if (n >= cfg.meta) return { cfg: nueva(grupo, n), texto: textoLlegada(Math.floor(n / PASO) * PASO) };
  if (cfg.meta - n <= CERCA && cfg.cerca !== cfg.meta) return { cfg: { ...cfg, cerca: cfg.meta }, texto: textoCerca(cfg.meta) };
  return { cfg, texto: null };
}

module.exports = { revisar, nueva, siguiente, casi, textoCerca, cerrado, CERCA };
