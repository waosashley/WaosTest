// Llamadas de voz salientes con baileys-voip (paquete oficial, todavía experimental).
// Solo se engancha al socket mientras dura la llamada: el resto del tiempo el bot funciona como siempre.
const TIMBRE_MS = 45_000;
const MAX_LLAMADA_MS = 10 * 60_000;
const COLA_MS = 700; // silencio antes de colgar, para que no se corte el final

// Llama a "jid". Devuelve la llamada: { musica(ruta), voz(ruta), saltar(), pausar(si), colgar(motivo), fin }.
// Una voz detiene la música mientras habla y luego la música sigue por donde iba. Si se piden varias, esperan su turno.
// alContestar(llamada); alAcabar('musica' | 'voz', sonó); alOir(pcm): lo que dice la otra persona (s16le, mono, 16 kHz).
// señal: AbortSignal para colgar.
// fin → { contesto, motivo: 'fin' | 'colgo' | 'rechazada' | 'sin-respuesta' | 'cancelada' | 'limite' | 'fallo', segundos }
async function marcar({ sock, jid, señal, alContestar, alAcabar, alOir }, { voip, timbreMs = TIMBRE_MS, maxMs = MAX_LLAMADA_MS } = {}) {
  const V = voip || await import('baileys-voip');
  const manager = V.createCallManager(sock);
  const error = e => console.error('[LLAMADA]', e.message);
  const desmontar = () => Promise.resolve(manager.destroy()).catch(error);
  manager.on('error', error);
  let llamada;
  try { llamada = await manager.place(jid); } catch (e) { await desmontar(); throw e; }
  llamada.on('error', error);

  let activa = 0, motivo = null, reloj;
  const colgar = m => { motivo ||= m; llamada.hangup().catch(error); };
  const pendientes = []; // voces en espera
  const reproductor = tipo => {
    const p = V.createAudioPlayer();
    p.on('error', e => console.error('[LLAMADA] audio:', e.message));
    p.on(V.AudioPlayerStatus.Idle, antes => {
      if (motivo || llamada.status === V.CallStatus.Ended) return;
      if (tipo === 'voz') { if (pendientes.length) decir(pendientes.shift()); else llamada.subscribe(musica); }
      alAcabar?.(tipo, !!antes?.resource?.playbackDuration);
    });
    return p;
  };
  const musica = reproductor('musica'), voz = reproductor('voz');
  const decir = ruta => { voz.play(V.createAudioResource(ruta)); llamada.subscribe(voz); };
  const control = {
    musica: ruta => musica.play(V.createAudioResource(ruta)),
    voz: ruta => { if (voz.state.status === V.AudioPlayerStatus.Idle) decir(ruta); else pendientes.push(ruta); },
    saltar: () => musica.stop(),
    pausar: si => (si ? musica.pause() : musica.unpause()),
    colgar,
  };

  const empezar = () => {
    if (activa) return;
    activa = Date.now();
    clearTimeout(reloj);
    reloj = setTimeout(() => colgar('limite'), maxMs);
    llamada.subscribe(musica);
    if (alOir) llamada.receiver.subscribe().on('data', alOir).on('error', error);
    alContestar?.(control);
  };
  control.fin = new Promise(resolve => {
    const terminar = () => {
      clearTimeout(reloj);
      const { by, reason } = llamada.state.endReason || {};
      if (!motivo) {
        if (by === 'peer') motivo = activa ? 'colgo' : /timeout|unanswered|no_?answer/i.test(reason || '') ? 'sin-respuesta' : 'rechazada';
        else { motivo = 'fallo'; console.error('[LLAMADA] terminó:', by, reason || ''); }
      }
      musica.stop();
      voz.stop();
      const segundos = activa ? Math.round((Date.now() - activa) / 1000) : 0;
      desmontar().then(() => resolve({ contesto: !!activa, motivo, segundos }));
    };
    if (llamada.status === V.CallStatus.Ended) terminar(); else llamada.once(V.CallStatus.Ended, terminar);
  });
  reloj = setTimeout(() => colgar('sin-respuesta'), timbreMs);
  if (señal?.aborted) colgar('cancelada');
  else señal?.addEventListener('abort', () => colgar('cancelada'), { once: true });
  if (llamada.status === V.CallStatus.Active) empezar(); else llamada.once(V.CallStatus.Active, empezar);
  return control;
}

// Llama, reproduce "archivo" en cuanto contesta y cuelga al acabar.
async function llamarConAudio({ archivo, alContestar, ...datos }, { colaMs = COLA_MS, ...opciones } = {}) {
  const llamada = await marcar({
    ...datos,
    alContestar: l => { l.musica(archivo); alContestar?.(); },
    alAcabar: (_, sono) => setTimeout(() => llamada.colgar(sono ? 'fin' : 'fallo'), colaMs),
  }, opciones);
  return llamada.fin;
}

module.exports = { marcar, llamarConAudio };
