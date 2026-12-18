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

function cuerpo(lista) {
  return '⚙️ *Procesos activos*\n\n' + lista.map(p =>
    `• *${p.tipo}* (#${p.id})\n  ${barra(p)}\n  ${p.detalle || 'en curso'} · ${segundos(p)}s`).join('\n\n');
}

// Mensaje con los botones: elegir un proceso para detenerlo, o detener todos
function interactivo(lista) {
  const botones = [{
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
    if (!actuales.length || expirado) {
      detenerMonitor(groupJid);
      await editar(sock, groupJid, key, { conversation: actuales.length ? '⏱️ Monitor cerrado.' : '✅ No hay procesos activos.' })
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

    if (!Procesos.listar().length) return reply({ text: '✅ No hay procesos activos.' });
    return abrirMonitor(sock, groupJid);
  },
};
