const IA = require('./ia');
const U = require('../lib/utils');
const Nombres = require('../lib/nombres');
const Roleplay = require('../lib/roleplay');
const { deepseekPrompt } = require('../lib/deepseek');

const MENSAJE_USO = [
  '*!ia2 <pregunta>* — pregunta a la IA',
  '*!ia2 priv <pregunta>* — la respuesta solo la ves tú',
  '*!ia2 help* — muestra esta ayuda',
  '*!ia2 disable* o *!ia2 sel off* — empieza un chat temporal vacío compartido con !ia',
  '*!ia2 history* — cierra el chat temporal y vuelve al historial normal del grupo',
  '*!ia2 sel <nombre>* — activa un perfil guardado; los perfiles se crean y editan con !ia',
  '*!ia2 roleplay create <nombre>* — crea un roleplay en este grupo',
  '*!ia2 roleplay list* — lista los roleplays',
  '*!ia2 roleplay delete <nombre>* — borra un roleplay',
  '*!ia2 roleplay on|off* — activa o desactiva el roleplay del grupo',
  '*!ia2 roleplay bot <rol> <nombre>* — pone nombre al narrador',
  '*!ia2 roleplay modo <rol> auto|mencion* — auto responde a todo; mencion solo si lo nombran, lo citan o lo mencionan',
  '*!ia2 add @usuario <rol> [personaje]* — añade a alguien a un roleplay, con nombre de personaje opcional',
  '*!ia2 rename @usuario <rol> <personaje>* — cambia el nombre de personaje',
  '*!ia2 remove @usuario <rol>* — quita a alguien de un roleplay',
].join('\n');
const ayuda = () => `Uso:\n${MENSAJE_USO.replace(/!(?=ia2?\b)/g, () => U.getPrefix())}`;

async function gestionarRoleplay({ groupJid, args, reply }) {
  const sub = (args[1] || '').toLowerCase();
  const nombre = args[2] || '';
  if (sub === 'on' || sub === 'off') {
    Roleplay.cambiarActivo(groupJid, sub === 'on');
    if (sub === 'on') return reply({ text: '🎭 Roleplay activado en este grupo.' });
    return reply({ text: '✅ Roleplay desactivado. Los mensajes de los participantes ya no se contestan en roleplay. Usa *!ia2 roleplay on* para reactivarlo.' });
  }
  if (sub === 'list') {
    const lista = Roleplay.listar(groupJid);
    if (!lista.length) return reply({ text: 'No hay roleplays en este grupo.' });
    const lineas = lista.map(rp => `• *${rp.nombre}* — narrador: ${Roleplay.narradorDe(rp)}, modo: ${Roleplay.modoDe(rp)}, participantes: ${rp.miembros.map(m => m.nombre).join(', ') || 'ninguno'}`);
    return reply({ text: `🎭 *Roleplays*\n${lineas.join('\n')}` });
  }
  if (!nombre) return reply({ text: ayuda() });
  if (sub === 'bot' || sub === 'modo') {
    const valor = args[3] || '';
    const rp = Roleplay.obtener(groupJid, nombre);
    if (!rp) return reply({ text: `❌ No existe el roleplay *${nombre}*.` });
    if (sub === 'bot') {
      if (!Roleplay.nombreValido(valor)) return reply({ text: '❌ Nombre no válido: usa letras, números, _ o - (máx. 30).' });
      Roleplay.fijarNarrador(groupJid, rp.nombre, valor);
      return reply({ text: `🎭 El narrador de *${rp.nombre}* se llama ahora *${valor}*.` });
    }
    if (!Roleplay.MODOS.includes(valor)) return reply({ text: '❌ Modo no válido: usa *auto* o *mencion*.' });
    Roleplay.fijarModo(groupJid, rp.nombre, valor);
    const descripcion = valor === 'auto' ? 'responde a todos los mensajes de los participantes' : 'solo responde si lo nombran, lo mencionan o citan una de sus respuestas';
    return reply({ text: `🎭 Modo de *${rp.nombre}*: *${valor}* (${descripcion}).` });
  }
  if (sub === 'create') {
    if (!Roleplay.nombreValido(nombre)) return reply({ text: '❌ Nombre no válido: usa letras, números, _ o - (máx. 30).' });
    if (!Roleplay.crear(groupJid, nombre)) return reply({ text: `❌ Ya existe el roleplay *${nombre}*.` });
    return reply({ text: `🎭 Roleplay *${nombre}* creado. Añade participantes con *!ia2 add @usuario ${nombre}*.` });
  }
  if (sub === 'delete') {
    if (!Roleplay.eliminar(groupJid, nombre)) return reply({ text: `❌ No existe el roleplay *${nombre}*.` });
    return reply({ text: `🗑️ Roleplay *${nombre}* eliminado.` });
  }
  return reply({ text: ayuda() });
}

async function gestionarMiembro({ sock, groupJid, sub, args, getTarget, reply }) {
  const libres = args.slice(1).filter(a => !a.startsWith('@'));
  const nombre = libres[0] || '';
  const personaje = libres[1] || '';
  if (!nombre) return reply({ text: ayuda() });
  if (personaje && !Roleplay.nombreValido(personaje)) return reply({ text: '❌ Nombre de personaje no válido: usa letras, números, _ o - (máx. 30).' });
  if (sub === 'rename' && !personaje) return reply({ text: ayuda() });
  const rp = Roleplay.obtener(groupJid, nombre);
  if (!rp) return reply({ text: `❌ No existe el roleplay *${nombre}*.` });

  const objetivo = getTarget();
  if (!objetivo) return reply({ text: '❌ Menciona a la persona con @usuario.' });
  const meta = await sock.groupMetadata(groupJid);
  const p = meta.participants.find(x => [x.id, x.lid, x.phoneNumber].some(j => U.userNum(j) === U.userNum(objetivo)));
  if (!p) return reply({ text: '❌ Esa persona no es miembro de este grupo.' });
  const nums = Roleplay.numerosDe(objetivo, p.id, p.lid, p.phoneNumber);

  if (sub === 'add') {
    const otro = Roleplay.rolDe(groupJid, nums);
    if (otro) return reply({ text: `❌ Ya participa en el roleplay *${otro.nombre}*. Un usuario solo puede estar en un roleplay a la vez.` });
    const nombreMiembro = personaje || await Nombres.obtener(sock, p.id || p.lid).catch(() => null) || U.userNum(p.id || p.lid);
    Roleplay.agregarMiembro(groupJid, rp.nombre, nums, nombreMiembro);
    return reply({ text: `✅ *${nombreMiembro}* añadido al roleplay *${rp.nombre}*.` });
  }

  const miembro = Roleplay.miembroDe(rp, nums);
  if (!miembro) return reply({ text: `❌ Esa persona no está en el roleplay *${rp.nombre}*.` });
  if (sub === 'rename') {
    Roleplay.renombrarMiembro(groupJid, rp.nombre, nums, personaje);
    return reply({ text: `✅ Ahora *${personaje}* es el personaje de esa persona en *${rp.nombre}*.` });
  }
  Roleplay.quitarMiembro(groupJid, rp.nombre, nums);
  return reply({ text: `✅ *${miembro.nombre}* quitado del roleplay *${rp.nombre}*.` });
}

// Misma IA y mismo contexto que !ia (historial del grupo y perfiles), pero con DeepSeek como backend.
// Con "roleplay", "add" y "remove" gestiona roleplays aparte, cuyo contexto es solo su propio historial.
module.exports = {
  name: 'ia2',
  public: true,
  run: async ctx => {
    const { sock, groupJid, senderJid, senderPn, args, reply, getTarget, abierto } = ctx;
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 !ia2 es solo para owners y VIP.' });
    if (!groupJid?.endsWith('@g.us')) return reply({ text: '❌ !ia2 solo funciona en grupos.' });

    const sub = (args[0] || '').toLowerCase();
    if (!sub || sub === 'help') return reply({ text: ayuda() });
    if (IA.PRIVADO.test(sub)) return IA.responderEnPrivado(ctx, { nombre: 'ia2', ia: deepseekPrompt, sinLimite: true });
    try {
      if (['disable', 'history', 'sel'].includes(sub)) return await IA.gestionarPerfiles({ ...ctx, sub });
      if (sub === 'roleplay') return await gestionarRoleplay({ groupJid, args, reply });
      if (sub === 'add' || sub === 'remove' || sub === 'rename') return await gestionarMiembro({ sock, groupJid, sub, args, getTarget, reply });
    } catch (e) {
      console.error('[IA2-ROLEPLAY]', e.message);
      return reply({ text: `❌ !ia2 falló: ${e.message}` });
    }

    const pregunta = args.join(' ').trim();

    try {
      await IA.responderCon(deepseekPrompt, { sock, groupJid, senderJid, pregunta, reply });
    } catch (e) {
      console.error('[IA2]', e.message);
      await reply({ text: `❌ !ia2 falló: ${e.message}` });
    }
  },
};
