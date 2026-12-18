const os = require('os');
const U = require('../lib/utils');
const Procesos = require('../lib/procesos');

const INTERVALO = 3000;
const DURACION_MAX = 15 * 60 * 1000;
// groupJid -> { timer }: un monitor activo por grupo
const monitores = new Map();
const BIZ = [{
  tag: 'biz',
  attrs: {},
  content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }],
}];

const barra = p => {
  if (p.progreso === null) return '⏳ en curso';
  const llenos = Math.round(p.progreso / 10);
  return `${'▰'.repeat(llenos)}${'▱'.repeat(10 - llenos)} ${p.progreso}%`;
};
const segundos = p => Math.round((Date.now() - p.inicio) / 1000);

// CPU del bot desde la última lectura, como porcentaje de todos los núcleos
let ultimaCpu = process.cpuUsage();
let ultimoT = process.hrtime.bigint();
function cpuBot() {
  const delta = process.cpuUsage(ultimaCpu);
  const t = process.hrtime.bigint();
  const ms = Number(t - ultimoT) / 1e6;
  ultimaCpu = process.cpuUsage();
  ultimoT = t;
  if (ms <= 0) return 0;
  return Math.min(100, ((delta.user + delta.system) / 1000 / ms / os.cpus().length) * 100);
}

function recursos() {
  const gb = bytes => (bytes / 1073741824).toFixed(1);
  const usadaSistema = os.totalmem() - os.freemem();
  return `🖥️ CPU bot: ${cpuBot().toFixed(1)}% · carga ${os.loadavg()[0].toFixed(2)} (${os.cpus().length} núcleos)\n` +
    `💾 RAM bot: ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB · sistema: ${gb(usadaSistema)}/${gb(os.totalmem())} GB`;
}

function cuerpo(lista) {
  const cabecera = `⚙️ *Procesos activos*\n\n${recursos()}\n\n`;
  if (!lista.length) return cabecera + 'No hay procesos en curso.';
  return cabecera + lista.map(p =>
    `• *${p.tipo}* (#${p.id})\n  ${barra(p)}\n  ${p.detalle || 'en curso'} · ${segundos(p)}s`).join('\n\n');
}

// Mensaje con los botones: elegir un proceso para detenerlo, o detener todos (sin procesos, solo actualizar)
function interactivo(lista) {
  const botones = lista.length ? [{
    name: 'single_select',
    buttonParamsJson: JSON.stringify({
      title: '⏹ Detener proceso',
      sections: [{
        title: 'Procesos',
        rows: lista.slice(0, 10).map(p => ({
          title: `#${p.id} ${p.tipo}`.slice(0, 24),
          description: `${p.progreso === null ? 'en curso' : `${p.progreso}%`} · ${p.detalle || ''}`.slice(0, 72),
          id: `!procesos detener ${p.id}`,
        })),
      }],
    }),
  }, {
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: '🛑 Detener todos', id: '!procesos detener todos' }),
  }] : [{
    name: 'quick_reply',
    buttonParamsJson: JSON.stringify({ display_text: '🔄 Actualizar', id: '!procesos' }),
  }];
  return {
    interactiveMessage: {
      header: { title: '⚙️ Procesos', hasMediaAttachment: false },
      body: { text: U.aPrefijo(cuerpo(lista)) },
      nativeFlowMessage: { buttons: botones },
    },
  };
}

// Baileys 7.1.0 no soporta `interactive` en sendMessage: se usa relayMessage con el nodo biz, igual que menu.js
const enviar = (sock, groupJid, contenido) => sock.relayMessage(groupJid, contenido, { additionalNodes: BIZ });

// Edita un mensaje propio ya enviado (protocolo MESSAGE_EDIT = 14)
const editar = (sock, groupJid, key, contenido) =>
  sock.relayMessage(groupJid, { protocolMessage: { key, type: 14, editedMessage: contenido } }, { additionalNodes: BIZ });

function detenerMonitor(groupJid) {
  const m = monitores.get(groupJid);
  if (!m) return;
  clearInterval(m.timer);
  monitores.delete(groupJid);
}

// Envía el mensaje de procesos y lo actualiza cada 3 s hasta que no quede nada en curso
async function abrirMonitor(sock, groupJid) {
  detenerMonitor(groupJid);
  const msgId = await enviar(sock, groupJid, interactivo(Procesos.listar()));
  if (!msgId) return;
  const key = { remoteJid: groupJid, fromMe: true, id: msgId };
  const inicio = Date.now();
  const timer = setInterval(async () => {
    const actuales = Procesos.listar();
    const expirado = Date.now() - inicio > DURACION_MAX;
    if (expirado) {
      detenerMonitor(groupJid);
      await editar(sock, groupJid, key, { conversation: '⏱️ Monitor cerrado.' })
        .catch(e => console.error('[PROCESOS] cierre', e.message));
      return;
    }
    await editar(sock, groupJid, key, interactivo(actuales))
      .catch(e => { console.error('[PROCESOS] actualización', e.message); detenerMonitor(groupJid); });
  }, INTERVALO);
  monitores.set(groupJid, { timer });
}

module.exports = {
  name: 'procesos',
  public: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply }) => {
    if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo owners pueden ver los procesos.' });

    if (args[0] === 'detener') {
      if (args[1] === 'todos') {
        const n = Procesos.cancelarTodos();
        return reply({ text: n ? `⏹ Deteniendo ${n} proceso(s).` : '✅ No hay procesos activos.' });
      }
      const id = Number(args[1]);
      if (!Procesos.cancelar(id)) return reply({ text: `No encontré el proceso #${args[1]}.` });
      return reply({ text: `⏹ Deteniendo el proceso #${id}...` });
    }

    return abrirMonitor(sock, groupJid);
  },
};
