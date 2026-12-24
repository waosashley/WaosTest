const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const SC = require('../lib/stickercustom');
const U = require('../lib/utils');
const { variantesMexico } = require('../lib/nombres');
const crearComandoGlobo = require('../lib/globo');
const { detectarMedia, descargar } = crearComandoGlobo;

const TUTORIAL = '📘 *Cómo crear tu sticker custom*\n' +
  '1. Pon tu personaje fuera del globo de esta plantilla (sin mover ni cambiar el tamaño del globo).\n' +
  '2. Responde a esa imagen con *!stickercustom add waos* (solo letras, máximo 10; se crea *!swaos*).\n' +
  '3. Úsalo con *!swaos tu texto* ($m separa arriba y abajo).\n' +
  'Otros: *!stickercustom plantilla*, *!stickercustom check* (responde a una imagen), *!stickercustom list*, *!stickercustom del <número>*';

// Muestra la plantilla con el tutorial en el mismo mensaje
const tutorial = (reply, aviso) => reply({ image: SC.leerBase(), caption: `${aviso}\n\n${TUTORIAL}` });

const pct = v => `${Math.round(v * 100)}%`;

function jidUsuario(jid) {
  return jidNormalizedUser(jid).replace(/@hosted$/, '@s.whatsapp.net').replace(/@hosted\.lid$/, '@lid');
}

async function aliasDe(jid, groupJid, ...sockets) {
  const esLid = jid.endsWith('@lid');
  const sufijo = esLid ? '@s.whatsapp.net' : '@lid';
  const metodo = esLid ? 'getPNForLID' : 'getLIDForPN';
  for (const sock of new Set(sockets.filter(Boolean))) {
    const alias = jidUsuario(await sock.signalRepository?.lidMapping?.[metodo]?.(jid).catch(() => null));
    if (alias.endsWith(sufijo)) return alias;
  }
  if (!groupJid?.endsWith('@g.us')) return '';
  for (const sock of new Set(sockets.filter(Boolean))) {
    const meta = await sock.groupMetadata?.(groupJid).catch(() => null);
    for (const p of meta?.participants || []) {
      const ids = [p.id, p.lid, p.phoneNumber].map(jidUsuario);
      if (ids.includes(jid)) {
        const alias = ids.find(id => id.endsWith(sufijo));
        if (alias) return alias;
      }
    }
  }
  return '';
}

module.exports = {
  name: 'stickercustom',
  aliases: ['scustom'],
  public: true,
  run: async ({ sock, msg, groupJid, args, reply, plugins, senderJid, senderPn, sockPrincipal }) => {
    // !scustom @usuario o !scustom yo: sticker en caliente con la foto de perfil y nombre (no se guarda).
    // WhatsApp no permite automencionarse, así que "yo" usa al remitente.
    const quiereYo = args[0]?.toLowerCase() === 'yo';
    const mencion = U.getMentionedJid(msg) || (quiereYo ? senderJid : null);
    if (mencion) {
      let objetivo = mencion;
      if (!U.esPrincipalVerdadera(senderJid, senderPn)) {
        if (U.esPrincipalVerdadera(mencion)) {
          objetivo = senderJid;
        } else {
          const jid = jidUsuario(mencion);
          const alias = await aliasDe(jid, groupJid, sockPrincipal, sock);
          const ids = [jid, alias].filter(Boolean);
          const esDueña = U.esPrincipalVerdadera(...ids);
          const esOtraCuenta = ![senderJid, senderPn].some(id => ids.includes(jidUsuario(id)));
          if ((esDueña && esOtraCuenta) || (!esDueña && U.esPrincipalVerdadera(...ids.flatMap(variantesMexico)))) {
            objetivo = senderJid;
          } else if (!alias && esOtraCuenta) {
            return reply({ text: '⚠️ No pude verificar la identidad del usuario para crear el sticker.' });
          }
        }
      }
      // En el subbot los nombres se resuelven con el socket principal (su mapa LID→número sí está completo)
      const enCaliente = crearComandoGlobo('scustom', 'plantilla-base.png', {
        prepararPlantilla: ({ sock: s }) => SC.personajeDe(s, objetivo, sockPrincipal || s),
      });
      const resto = quiereYo ? args.slice(1) : args;
      return enCaliente.run({ sock, msg, groupJid, args: resto.filter(a => !a.startsWith('@')), reply });
    }

    const [sub, ...resto] = args;
    const registro = SC.leerRegistro();
    const lista = Object.keys(registro);

    if (sub === 'check') {
      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const media = detectarMedia(quoted);
      if (media?.tipo !== 'imagen') return reply({ text: 'Responde a una imagen para ver el área del texto.' });
      try {
        const buffer = await descargar(sock, msg, media);
        if (!(await SC.esPlantillaBase(buffer))) {
          return reply({
            image: SC.leerBase(),
            caption: '❌ Esa no es la plantilla oficial. Usa esta: pon tu personaje fuera del globo y responde con la imagen a *!stickercustom add waos*',
          });
        }
        // El área del texto es siempre la del globo oficial, no la de la imagen del usuario
        const area = await SC.detectarGlobo(SC.leerBase());
        const normalizada = await sharp(buffer).rotate().flatten({ background: '#ffffff' }).png().toBuffer();
        const { width: W, height: H } = await sharp(normalizada).metadata();
        const x = Math.round(area.x * W);
        const y = Math.round(area.y * H);
        const w = Math.round(area.w * W);
        const h = Math.round(area.h * H);
        const grosor = Math.max(4, Math.round(W / 150));
        const marco = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="red" stroke-width="${grosor}"/></svg>`);
        const imagen = await sharp(normalizada).composite([{ input: marco, top: 0, left: 0 }]).png().toBuffer();
        return reply({ image: imagen, caption: '🔍 Límite del texto (rojo): área del globo de la plantilla oficial. El texto no sale de este marco.\n' +
          `• Posición: ${pct(area.x)} desde la izquierda, ${pct(area.y)} desde arriba\n` +
          `• Tamaño: ${pct(area.w)} × ${pct(area.h)} · x ${x}, y ${y}, ${w}×${h} px (imagen ${W}×${H})` });
      } catch (e) {
        console.error('[STICKERCUSTOM]', e.message);
        return reply({ text: `❌ No pude revisar la imagen: ${e.message}` });
      }
    }

    if (sub === 'plantilla') {
      return reply({ image: SC.leerBase(), caption: '🖼️ Plantilla oficial. Pon tu personaje fuera del globo y responde con la imagen a *!stickercustom add waos*' });
    }

    if (sub === 'list') {
      if (!lista.length) return reply({ text: 'No hay stickers custom todavía.' });
      return reply({ text: '🖼️ *Stickers custom*\n' + lista.map((c, i) => `${i + 1}. !${c}`).join('\n') + '\n\nBorrar: *!stickercustom del <número>*' });
    }

    if (sub === 'del') {
      const n = parseInt(resto[0], 10);
      if (!lista.length || !Number.isInteger(n) || n < 1 || n > lista.length) {
        return reply({ text: 'Número inválido. Mira la lista con *!stickercustom list*.' });
      }
      const cmd = lista[n - 1];
      fs.rmSync(path.join(SC.CARPETA, registro[cmd].archivo), { force: true });
      delete registro[cmd];
      SC.guardarRegistro(registro);
      return reply({ text: `🗑️ Eliminado !${cmd}` });
    }

    if (sub === 'add') {
      const m = resto.join(' ').trim().match(/^"?!?(\p{L}+)"?$/u);
      if (!m || m[1].length > 10) return tutorial(reply, '❌ Nombre inválido: solo letras y máximo 10.');
      // Dueña y owners registran el comando sin la "s"; el resto siempre con "s" para no chocar con comandos del bot
      const cmd = (U.isBotOwner(senderJid, senderPn) ? m[1] : 's' + m[1]).toLowerCase();
      if (plugins?.has(cmd) || registro[cmd]) return reply({ text: `❌ !${cmd} ya existe. Elige otro nombre.` });

      const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
      const media = detectarMedia(quoted);
      if (media?.tipo !== 'imagen') return tutorial(reply, '❌ Responde a una imagen hecha con la plantilla.');

      try {
        const buffer = await descargar(sock, msg, media);
        const interior = await SC.agregar(cmd, buffer);
        if (!interior) {
          return reply({
            image: SC.leerBase(),
            caption: `❌ Esa no es la plantilla oficial. Usa esta: pon tu personaje fuera del globo y responde con la imagen a *!stickercustom add ${m[1]}*`,
          });
        }
        return reply({ text: `✅ Creado !${cmd}. Úsalo así: *!${cmd} <texto>* (usa $m para arriba y abajo)` });
      } catch (e) {
        console.error('[STICKERCUSTOM]', e.message);
        return reply({ text: `❌ No pude guardar el sticker custom: ${e.message}` });
      }
    }

    return tutorial(reply, 'Usa el comando así:');
  },
};
