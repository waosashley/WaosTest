const U = require('../lib/utils');
const Mutes = require('../lib/mutes');
const Roles = require('../lib/roles');

// !tester, !owner y !vip funcionan igual: add @usuario [tiempo] | del @usuario | list
// Tester: todos los comandos, incluidos los exclusivos de la dueña principal (!sh, !eval...). Solo ella puede darlo o quitarlo.
// Owner: privilegios de la dueña, incluido gestionar roles (salvo los owners temporales y los comandos solo de la dueña principal).
// VIP: comandos de staff, sin gestionar roles ni las funciones reservadas a dueña y owners.
const DESCRIPCION = {
  tester: 'Un tester puede usar todos los comandos, incluidos los que controlan el servidor (!sh y !eval).',
  owner: 'Un owner tiene los privilegios de la dueña, salvo sus comandos exclusivos.',
  vip: 'Un VIP puede usar los comandos de staff (!cowners), pero no gestionar owners ni VIP.',
};
const JERARQUIA = ['tester', 'owner', 'vip'];
const ACCIONES = { add: 'add', del: 'del', remove: 'del', list: 'list' };
// Atajos: equivalen a !vip add, !vip del, etc.
const ATAJOS = {
  addtester: 'add', deltester: 'del', addtestertemp: 'temp',
  addowner: 'add', delowner: 'del', addownertemp: 'temp',
  addvip: 'add', delvip: 'del', addviptemp: 'temp',
};

const uso = rol => U.aPrefijo([
  'Uso:',
  `*!${rol} add @usuario [tiempo]* (sin tiempo es permanente; ej. 1h, 7d)`,
  `*!${rol} del @usuario*`,
  `*!${rol} list*`,
  'También puedes responder a un mensaje suyo o escribir su número.',
  '',
  DESCRIPCION[rol],
].join('\n'));

// Persona indicada: mención, número escrito o autor del mensaje citado
async function buscarObjetivo({ sock, msg, getTarget }, numero, accion) {
  if (!numero || U.getMentionedJid(msg)) return getTarget();
  const jid = `${numero.replace(/\D/g, '')}@s.whatsapp.net`;
  const [encontrado] = await Promise.resolve(sock.onWhatsApp(jid)).catch(() => []) || [];
  if (encontrado?.exists) return encontrado.jid;
  return accion === 'del' ? jid : null;
}

function crearComando(rol) {
  const nombre = Roles.NOMBRE_ROL[rol];

  return {
    name: rol,
    aliases: [`add${rol}`, `del${rol}`, `add${rol}temp`],
    run: async ctx => {
      const { sock, senderJid, senderPn, command, reply } = ctx;
      const atajo = ATAJOS[command];
      const accion = atajo === 'temp' ? 'add' : atajo || ACCIONES[(ctx.args[0] || '').toLowerCase()];
      const args = atajo ? ctx.args : ctx.args.slice(1);

      if (!accion) return reply({ text: uso(rol) });
      if (accion === 'list') {
        if (!U.isBotOwner(senderJid, senderPn)) return reply({ text: '🔒 Solo el staff del bot puede ver esta lista.' });
        return reply({ text: Roles.bloque(`*Lista de ${nombre}:*`, await Roles.filas(sock, U.listarRol(rol), true)) });
      }
      if (!U.puedeGestionarRoles(rol, senderJid, senderPn)) {
        return reply({ text: rol === 'tester'
          ? '🔒 Solo la dueña principal puede gestionar los testers.'
          : '🔒 Solo la dueña principal, los testers y los owners permanentes pueden gestionar owners y VIP.' });
      }

      const sueltos = args.filter(a => !a.startsWith('@'));
      const numero = sueltos.find(a => /^\+?\d{8,15}$/.test(a));
      const extra = sueltos.filter(a => a !== numero);
      const ms = extra.length ? Mutes.parseDuracion(extra[0]) : null;
      // Un tiempo mal escrito no debe acabar dando un rol permanente
      if (extra.length > 1 || (extra.length && (!ms || accion === 'del'))) {
        return reply({ text: `❌ No entiendo "${extra.join(' ')}".\n\n${uso(rol)}` });
      }
      if (atajo === 'temp' && !ms) return reply({ text: U.aPrefijo(`Uso: !${command} @usuario <tiempo> (ej. 60s, 1h, 1d)`) });

      const target = await buscarObjetivo(ctx, numero, accion);
      if (!target) return reply({ text: numero ? '❌ Ese número no tiene WhatsApp o no pude comprobarlo.' : uso(rol) });
      const jids = await Roles.identificadores(sock, target);
      const quien = `@${U.userNum(target)}`;
      const responder = texto => reply({ text: U.aPrefijo(texto), mentions: [target] });
      if (U.esPrincipalVerdadera(...jids)) return responder(`ℹ️ ${quien} es la dueña principal: su rol no se puede cambiar.`);
      const actual = U.rolDe(...jids);

      if (accion === 'del') {
        if (!U.quitarRol(rol, jids)) {
          return responder(actual
            ? `ℹ️ ${quien} no es ${nombre}, es ${Roles.NOMBRE_ROL[actual.rol]}. Usa !${actual.rol} del para quitárselo.`
            : `ℹ️ ${quien} no es ${nombre}.`);
        }
        const queda = U.rolDe(...jids);
        return responder(`✅ ${quien} ya no es ${nombre}.${queda ? ` Sigue siendo ${Roles.NOMBRE_ROL[queda.rol]}.` : ''}`);
      }

      // Un owner no puede rebajar a un tester dándole otro rol
      if (actual?.rol === 'tester' && rol !== 'tester') {
        return responder(`ℹ️ ${quien} es tester. La dueña principal debe usar antes !tester del.`);
      }
      const permanente = actual && actual.restanteMs == null;
      if (permanente && (actual.rol === rol || (ms && JERARQUIA.indexOf(actual.rol) < JERARQUIA.indexOf(rol)))) {
        return responder(`ℹ️ ${quien} ya es ${Roles.NOMBRE_ROL[actual.rol]} permanente.`);
      }
      U.darRol(rol, jids, ms);
      const antes = actual && actual.rol !== rol ? ` Antes era ${Roles.NOMBRE_ROL[actual.rol]}.` : '';
      return responder(`${ms ? '⏳' : '✅'} ${quien} ahora es ${nombre} ${ms ? `durante ${Mutes.formatoRestante(ms)}` : 'permanente'}.${antes}\n${DESCRIPCION[rol]}`);
    },
  };
}

module.exports = JERARQUIA.map(crearComando);
