// Llamadas de voz salientes con baileys-voip (paquete oficial, todavía experimental).
// Solo se engancha al socket mientras dura la llamada: el resto del tiempo el bot funciona como siempre.
const TIMBRE_MS = 45_000;
const MAX_LLAMADA_MS = 10 * 60_000;
const COLA_MS = 700; // silencio antes de colgar, para que no se corte el final

// Llama a "jid" y reproduce "archivo" en cuanto contesta. Cuelga al acabar.
// señal: AbortSignal para colgar antes. → { contesto, motivo: 'fin' | 'colgo' | 'rechazada' | 'sin-respuesta' | 'cancelada' | 'limite' | 'fallo', segundos }
async function llamarConAudio({ sock, jid, archivo, señal, alContestar }, { voip, timbreMs = TIMBRE_MS, maxMs = MAX_LLAMADA_MS, colaMs = COLA_MS } = {}) {
  const V = voip || await import('baileys-voip');
  const manager = V.createCallManager(sock);
  manager.on('error', e => console.error('[LLAMADA]', e.message));
  const temporizadores = [];
  let llamada, player;
  try {
    llamada = await manager.place(jid);
    llamada.on('error', e => console.error('[LLAMADA]', e.message));
    let activa = 0, motivo = null;
    const colgar = m => { motivo ||= m; llamada.hangup().catch(e => console.error('[LLAMADA]', e.message)); };
    const tras = (ms, m) => temporizadores.push(setTimeout(() => colgar(m), ms));

    const fin = new Promise(resolve => {
      const terminar = () => resolve(llamada.state.endReason || {});
      if (llamada.status === V.CallStatus.Ended) terminar(); else llamada.once(V.CallStatus.Ended, terminar);
    });
    const empezar = () => {
      if (activa) return;
      activa = Date.now();
      temporizadores.splice(0).forEach(clearTimeout);
      tras(maxMs, 'limite');
      const recurso = V.createAudioResource(archivo);
      player = V.createAudioPlayer();
      player.on('error', e => { console.error('[LLAMADA] audio:', e.message); colgar('fallo'); });
      player.on(V.AudioPlayerStatus.Idle, () => tras(colaMs, recurso.playbackDuration ? 'fin' : 'fallo'));
      llamada.subscribe(player);
      player.play(recurso);
      alContestar?.();
    };
    tras(timbreMs, 'sin-respuesta');
    if (señal?.aborted) colgar('cancelada');
    else señal?.addEventListener('abort', () => colgar('cancelada'), { once: true });
    if (llamada.status === V.CallStatus.Active) empezar(); else llamada.once(V.CallStatus.Active, empezar);

    const { by, reason } = await fin;
    if (!motivo) {
      if (by === 'peer') motivo = activa ? 'colgo' : /timeout|unanswered|no_?answer/i.test(reason || '') ? 'sin-respuesta' : 'rechazada';
      else motivo = 'fallo';
      if (motivo === 'fallo') console.error('[LLAMADA] terminó:', by, reason || '');
    }
    return { contesto: !!activa, motivo, segundos: activa ? Math.round((Date.now() - activa) / 1000) : 0 };
  } finally {
    temporizadores.forEach(clearTimeout);
    player?.stop();
    await Promise.resolve(manager.destroy()).catch(e => console.error('[LLAMADA]', e.message));
  }
}

module.exports = { llamarConAudio };
