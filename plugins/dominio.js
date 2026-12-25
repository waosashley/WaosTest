const U = require('../lib/utils');
const Dominio = require('../lib/dominio');

const AYUDA = [
  '🌐 *Dirección fija para tus páginas*',
  '1️⃣ Entra en https://www.duckdns.org con tu cuenta de Google o GitHub.',
  '2️⃣ Crea un subdominio (por ejemplo, *mibot*) y copia tu *token*, que sale arriba.',
  '3️⃣ Mándame por aquí: *!dominio mibot tu-token*',
  '',
  '*!dominio off* vuelve al enlace temporal de antes.',
].join('\n');

// Conecta un subdominio de DuckDNS. Solo la dueña principal y solo por privado: el mensaje lleva una clave.
module.exports = {
  name: 'dominio',
  privado: true,
  segundoPlano: true,
  run: async ({ sock, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    if (subbot) return;
    if (!U.esPrincipalVerdadera(senderJid, senderPn) || !U.esPrincipalReal(senderJid, senderPn)) return reply({ text: '🔒 Solo la dueña principal puede usar este comando.' });
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    if (groupJid.endsWith('@g.us')) return responder(args.length > 1 ? '⚠️ Eso va por privado. *Borra ese mensaje para todos* y pide un token nuevo en DuckDNS: aquí lo pudo ver cualquiera.' : '🔒 Escríbeme *!dominio* por privado.');

    const orden = (args[0] || '').toLowerCase();
    if (orden === 'off') return responder(Dominio.quitar() ? '✅ Listo: las próximas páginas usarán el enlace temporal de antes.' : 'ℹ️ No había ningún dominio puesto.');
    if (!orden) {
      const e = Dominio.estado();
      if (!e.nombre) return responder(AYUDA);
      if (e.activo) return responder(`🌐 *${e.nombre}* está funcionando.\nEl certificado se renueva solo (el actual dura hasta el ${new Date(e.vence).toLocaleDateString('es')}).\n\n*!dominio off* lo quita.`);
      return responder(e.probado ? `⚠️ *${e.nombre}* está puesto, pero ahora no funciona, así que uso el enlace temporal.` : `⏳ Falta que abras https://prueba.${e.nombre}\nSi no carga, tu proveedor está bloqueando el puerto 443.`);
    }
    const nombre = orden.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.duckdns\.org$/, ''), token = (args[1] || '').toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(nombre) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token)) return responder(AYUDA);

    await responder('⏳ Preparando tu dirección y su certificado. Puede tardar unos 3 minutos…');
    try {
      const url = await Dominio.configurar(nombre, token, () => {
        sock.sendMessage(groupJid, { text: U.aPrefijo('✅ ¡Funciona! Desde ahora *!panel*, *!administracion* y *!scustom* usan tu dirección fija.') }).catch(e => console.error('[DOMINIO]', e.message));
      });
      await responder(`🔐 Certificado listo. Último paso: abre esto en tu navegador para comprobar que se llega desde fuera:\n${url}\n\nSi no carga, tu proveedor bloquea el puerto 443; mientras tanto sigo usando el enlace temporal.\n🧹 Ya puedes borrar tu mensaje con el token.`);
    } catch (e) {
      console.error('[DOMINIO]', e.message);
      await responder(`❌ No se pudo: ${/DuckDNS|en marcha/.test(e.message) ? e.message : e.code === 'EADDRINUSE' ? 'otro programa usa el puerto 443' : 'falló el certificado. Prueba otra vez en unos minutos'}.\nMientras tanto todo sigue funcionando como antes.`);
    }
  },
};
