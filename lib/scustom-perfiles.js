const { randomBytes } = require('node:crypto');
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const U = require('./utils');
const SC = require('./stickercustom');

// Perfiles del editor de stickers: a quién pertenece cada sticker. Una persona = un perfil, aunque WhatsApp
// la muestre a veces con su número y a veces con su LID. El id es al azar, para no enseñar el número en la web.
const ARCHIVO = 'scustomPerfiles.json';
const leer = () => U.loadJSON(ARCHIVO, {});
const guardar = perfiles => U.saveJSON(ARCHIVO, perfiles);

const jidUsuario = jid => jidNormalizedUser(jid || '').replace(/@hosted$/, '@s.whatsapp.net').replace(/@hosted\.lid$/, '@lid');

const obtener = id => { const p = leer(); return typeof id === 'string' && Object.hasOwn(p, id) ? p[id] : null; };
const activo = id => { const p = obtener(id); return !!p && !p.bloqueado; };

// Número y LID de quien escribe, en el mismo formato siempre
async function identidades(jids, ...sockets) {
  const ids = new Set(jids.map(jidUsuario).filter(j => /@(lid|s\.whatsapp\.net)$/.test(j)));
  for (const sock of sockets) {
    for (const jid of [...ids]) {
      const metodo = jid.endsWith('@lid') ? 'getPNForLID' : 'getLIDForPN';
      const alias = jidUsuario(await Promise.resolve(sock?.signalRepository?.lidMapping?.[metodo]?.(jid)).catch(() => null));
      if (/@(lid|s\.whatsapp\.net)$/.test(alias)) ids.add(alias);
    }
  }
  return [...ids];
}

// Perfil de esa persona; lo crea la primera vez. Si tenía uno por número y otro por LID, los une.
function registrar(ids, nombre) {
  if (!ids.length) return null;
  const perfiles = leer();
  const [id = randomBytes(9).toString('hex'), ...repetidos] = Object.keys(perfiles).filter(k => perfiles[k].ids.some(j => ids.includes(j)));
  const p = perfiles[id] ||= { ids: [], creado: new Date().toISOString() };
  for (const otro of repetidos) {
    p.ids.push(...perfiles[otro].ids);
    if (perfiles[otro].bloqueado) p.bloqueado = true;
    SC.reasignar(otro, id);
    delete perfiles[otro];
  }
  p.ids = [...new Set([...p.ids, ...ids])];
  p.nombre = String(nombre || p.nombre || '').slice(0, 40);
  p.ultimo = new Date().toISOString();
  guardar(perfiles);
  return id;
}

function bloquear(id, si) {
  const perfiles = leer();
  if (!Object.hasOwn(perfiles, id)) return false;
  if (si) perfiles[id].bloqueado = true; else delete perfiles[id].bloqueado;
  guardar(perfiles);
  return true;
}

module.exports = { leer, obtener, activo, identidades, registrar, bloquear };
