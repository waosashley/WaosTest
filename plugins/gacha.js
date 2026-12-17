const fs = require('fs');
const U = require('../lib/utils');
const G = require('../lib/gacha');

const USO_ADD = 'Uso: responde a una imagen con *!gacha add Nombre | Fuente | Valor | Genero | 1/N* (Valor puede ser un número o *random*; 1/N es opcional, por defecto 1/500)';
const USO = [
  'Uso:',
  '*!gacha on/off* (admins): activa o apaga el gacha en este grupo',
  '*!gacha global on/off* (owner): activa o apaga el gacha en todos los grupos',
  '*!gacha test on/off* (owner): quita cooldowns y permite usar el gacha a la owner',
  '*!gacha add* (owner): registra una waifu respondiendo a una imagen',
  '*!gacha addimage (número o nombre)* (owner): añade otra imagen a una waifu respondiendo a una imagen',
  '*!gacha listimage (número o nombre)* (owner): lista las imágenes de una waifu con su número',
  '*!gacha delimage (número o nombre) (número de imagen)* (owner): borra una imagen de una waifu',
  '*!gacha del <nombre>* (owner): borra una waifu personalizada en todos los grupos',
  '*!gacha edit <nombre> campo valor* (owner): cambia nombre, fuente, valor, genero o probabilidad',
  '*!gacha ajustar* (owner): pasa a 1/500 las waifus con probabilidad menor a 1/150',
  '*!gacha reset* (owner): reinicia el progreso del gacha en este grupo (dueños, valores, cooldowns)',
  '*!gacha restore* (owner): deshace el último reset del grupo (puedes encadenarlos)',
  '*!gacha list*: muestra las waifus registradas con su dueño y valor',
  '*!gacha probs*: muestra el nombre y la probabilidad (1/N) de cada waifu',
].join('\n');

const USO_EDIT = `Uso: *!gacha edit (nombre o ID) campo valor*\nCampos: nombre, fuente, valor, genero, probabilidad (1/N; vacío = 1/${G.DEN_PREDETERMINADO})`;
const USO_ADDIMAGE = 'Uso: responde a una imagen con *!gacha addimage (número o nombre de personaje)*';
const USO_DELIMAGE = 'Uso: *!gacha delimage (número o nombre de personaje) (número de imagen)*. Mira los números con *!gacha listimage*.';

// Personalizado por número (el de !gacha list), ID o nombre exacto.
function resolverPersonalizado(groupJid, texto) {
  const t = String(texto ?? '').trim();
  if (!t) return {};
  const lista = G.personalizados(groupJid).sort((a, b) => a.creado - b.creado);
  if (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= lista.length) return { p: lista[Number(t) - 1] };
  const porId = G.personalizadoPorId(t);
  if (porId) return { p: porId };
  const coincidencias = G.personalizadosConNombre(t);
  if (coincidencias.length === 1) return { p: coincidencias[0] };
  if (coincidencias.length > 1) return { ambiguos: coincidencias };
  return {};
}

const avisoNoEncontrado = (texto) => `❌ No encontré ninguna waifu personalizada *${texto}*. Usa *!gacha list* para ver los números.`;
const avisoAmbiguo = (coincidencias) => `⚠️ Hay ${coincidencias.length} personalizadas con ese nombre. Usa su ID:\n${coincidencias.map(p => `• ${p.nombre} → ${p.id}`).join('\n')}`;

const onOff = (texto) => {
  const v = texto?.toLowerCase();
  return v === 'on' ? true : v === 'off' ? false : null;
};

module.exports = {
  name: 'gacha',
  public: true,
  run: async ({ sock, msg, groupJid, senderJid, isOwner, isAdmin, args, reply }) => {
    const [sub, ...resto] = args || [];
    const accion = sub?.toLowerCase();

    if (accion === 'list') {
      const lista = G.personalizados(groupJid).sort((a, b) => a.creado - b.creado);
      if (!lista.length) return reply({ text: '🎴 Aún no hay waifus registradas en este grupo.' });
      const menciones = [];
      const filas = lista.map((p, i) => {
        const dueno = p.duenoJid ? `@${U.userNum(p.duenoJid)}` : 'Libre';
        if (p.duenoJid) menciones.push(p.duenoJid);
        return `${i + 1}. ${p.nombre} · ${dueno} (${p.valor})`;
      });
      return reply({ text: `🎴 *Waifus registradas* (${lista.length})\n\n${filas.join('\n')}`, mentions: menciones });
    }

    if (accion === 'probs') {
      const lista = G.personalizados(groupJid).sort((a, b) => a.creado - b.creado);
      if (!lista.length) return reply({ text: '🎴 Aún no hay waifus registradas en este grupo.' });
      const filas = lista.map((p, i) => `${i + 1}. ${p.nombre} (1/${p.denominador || G.DEN_PREDETERMINADO})`);
      return reply({ text: `🎲 *Probabilidades* (${lista.length})\n\n${filas.join('\n')}` });
    }

    if (accion === 'on' || accion === 'off') {
      if (!isAdmin) return reply({ text: '🔒 Solo los admins del grupo pueden activar o apagar el gacha.' });
      const on = accion === 'on';
      G.setGrupoActivo(groupJid, on);
      return reply({ text: on ? '🎴 Gacha activado en este grupo.' : '💤 Gacha apagado en este grupo.' });
    }

    if (accion === 'global') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner puede cambiar el gacha global.' });
      const on = onOff(resto[0]);
      if (on === null) return reply({ text: 'Uso: *!gacha global on/off*' });
      G.setGlobalActivo(on);
      return reply({ text: on ? '🌍 Gacha global activado.' : '🌍 Gacha global apagado: los usuarios no pueden usarlo (la owner con test sí).' });
    }

    if (accion === 'test') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner puede usar el modo test.' });
      const on = onOff(resto[0]);
      if (on === null) return reply({ text: 'Uso: *!gacha test on/off*' });
      G.setModoTest(senderJid, on);
      return reply({ text: on
        ? '🧪 Modo test activado: la owner no tiene cooldowns y puede usar el gacha.'
        : '✅ Modo test desactivado: la owner ya no puede usar el gacha.' });
    }

    if (accion === 'ajustar') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede ajustar las probabilidades.' });
      const cambiados = G.ajustarProbabilidades();
      return reply({ text: cambiados
        ? `🎲 ${cambiados} waifu(s) con probabilidad menor a 1/150 pasaron a 1/${G.DEN_PREDETERMINADO}.`
        : `🎲 Ninguna waifu tiene probabilidad menor a 1/150; no cambió nada.` });
    }

    if (accion === 'reset') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner principal puede reiniciar el gacha del grupo.' });
      const externos = G.reiniciarGrupo(groupJid);
      return reply({ text: `♻️ Gacha reiniciado en este grupo: sin personajes reclamados, valores de fábrica y ${externos} personaje(s) de AniList/RAWG borrados. Usa *!gacha restore* para deshacerlo.` });
    }

    if (accion === 'restore') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner principal puede restaurar el gacha del grupo.' });
      const copia = G.restaurarGrupo(groupJid);
      if (!copia) return reply({ text: '❌ No hay ningún reset que deshacer en este grupo.' });
      const fecha = new Date(copia.creado).toISOString().replace('T', ' ').slice(0, 16);
      return reply({ text: `↩️ Gacha restaurado en este grupo al estado previo al reset del ${fecha} UTC.` });
    }

    if (accion === 'del') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede borrar personajes.' });
      const nombre = resto.join(' ').trim();
      if (!nombre) return reply({ text: 'Uso: *!gacha del (nombre de personaje personalizado)*' });
      // Por ID (útil cuando hay repetidas): !gacha del <id>
      const porId = G.personalizadoPorId(nombre);
      if (porId) {
        G.eliminarPersonalizado(porId.id);
        return reply({ text: `🗑️ *${porId.nombre}* (${porId.id}) eliminada del gacha en todos los grupos.` });
      }
      const coincidencias = G.personalizadosConNombre(nombre);
      if (coincidencias.length > 1) {
        const ids = coincidencias.map(p => `• ${p.nombre} → *!gacha del ${p.id}*`).join('\n');
        return reply({ text: `⚠️ Hay ${coincidencias.length} personalizadas con ese nombre. Borra la que quieras por ID:\n${ids}` });
      }
      if (coincidencias.length === 1) {
        G.eliminarPersonalizado(coincidencias[0].id);
        return reply({ text: `🗑️ *${coincidencias[0].nombre}* eliminada del gacha en todos los grupos.` });
      }
      const res = G.buscar(groupJid, nombre);
      if (!res.personaje) return reply({ text: G.mensajeBusqueda(res, nombre) });
      return reply({ text: `❌ *${res.personaje.nombre}* no es un personalizado; solo se pueden borrar los de *!gacha add*.` });
    }

    if (accion === 'edit') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede editar personajes.' });
      const tokens = resto;
      // Busca el primer campo cuyo lado izquierdo identifique un único personalizado (por ID o por nombre).
      let objetivo = null, i = -1;
      for (let k = 1; k < tokens.length && !objetivo; k++) {
        if (!G.CAMPOS_EDITABLES[tokens[k].toLowerCase()]) continue;
        const t = tokens.slice(0, k).join(' ');
        const porId = G.personalizadoPorId(t);
        const porNombre = G.personalizadosConNombre(t);
        if (porId) { objetivo = porId; i = k; }
        else if (porNombre.length === 1) { objetivo = porNombre[0]; i = k; }
        else if (porNombre.length > 1) {
          const ids = porNombre.map(p => `• ${p.nombre} → *!gacha edit ${p.id} ...*`).join('\n');
          return reply({ text: `⚠️ Hay ${porNombre.length} personalizadas con ese nombre. Edita una por ID:\n${ids}` });
        }
      }
      if (!objetivo) return reply({ text: USO_EDIT });

      const campo = tokens[i].toLowerCase();
      const valorTexto = tokens.slice(i + 1).join(' ').trim();
      let nuevo;
      if (campo === 'nombre') {
        if (!valorTexto) return reply({ text: '❌ El nombre no puede estar vacío.' });
        if (G.personalizadosConNombre(valorTexto).some(p => p.id !== objetivo.id)) return reply({ text: `❌ Ya existe otra personalizada llamada *${valorTexto}*.` });
        nuevo = valorTexto;
      } else if (campo === 'fuente' || campo === 'genero') {
        if (!valorTexto) return reply({ text: campo === 'fuente' ? '❌ La fuente no puede estar vacía.' : '❌ El género no puede estar vacío.' });
        nuevo = valorTexto;
      } else if (campo === 'valor') {
        if (valorTexto.toLowerCase() === 'random') nuevo = Math.floor(Math.random() * 10000) + 1;
        else {
          nuevo = Number(valorTexto);
          if (!valorTexto || !Number.isInteger(nuevo) || nuevo < 0) return reply({ text: '❌ El valor debe ser un entero mayor o igual a 0, o *random*.' });
        }
      } else if (campo === 'probabilidad') {
        // Vacío → por defecto
        const den = G.parseDenominador(valorTexto);
        if (den === null) return reply({ text: '❌ La probabilidad debe ser 1/N con N entero mayor o igual a 1 (ej. 1/100). Déjala vacía para la de por defecto.' });
        if (!G.probabilidadCabe(den, objetivo.id)) return reply({ text: '❌ Esa probabilidad hace que las personalizadas sumen más del 100 %. Baja el valor de N.' });
        nuevo = den;
      }

      G.editarPersonalizado(objetivo.id, campo, nuevo);
      const mostrado = campo === 'probabilidad' ? `1/${nuevo}` : nuevo;
      return reply({ text: `✏️ *${objetivo.nombre}*: ${campo} → *${mostrado}*.` });
    }

    if (accion === 'addimage') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede añadir imágenes.' });
      const imagen = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
      const texto = resto.join(' ').trim();
      if (!imagen || !texto) return reply({ text: USO_ADDIMAGE });
      const res = resolverPersonalizado(groupJid, texto);
      if (res.ambiguos) return reply({ text: avisoAmbiguo(res.ambiguos) });
      if (!res.p) return reply({ text: avisoNoEncontrado(texto) });
      let buffer;
      try {
        buffer = await U.downloadImageBuffer(imagen);
      } catch (e) {
        console.error('[GACHA-ADDIMAGE]', e.message);
        return reply({ text: '❌ No pude descargar la imagen.' });
      }
      const total = G.agregarImagen(res.p.id, buffer);
      return reply({ text: `🖼️ Imagen añadida a *${res.p.nombre}* (${total} en total).` });
    }

    if (accion === 'listimage') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede listar imágenes.' });
      const texto = resto.join(' ').trim();
      if (!texto) return reply({ text: 'Uso: *!gacha listimage (número o nombre de personaje)*' });
      const res = resolverPersonalizado(groupJid, texto);
      if (res.ambiguos) return reply({ text: avisoAmbiguo(res.ambiguos) });
      if (!res.p) return reply({ text: avisoNoEncontrado(texto) });
      const total = G.imagenesDe(res.p).length;
      for (let i = 0; i < total; i++) {
        await sock.sendMessage(groupJid, {
          image: fs.readFileSync(G.rutaImagen(res.p, i)),
          caption: `🖼️ *${res.p.nombre}* · imagen ${i + 1}/${total}`,
        }, { quoted: msg });
      }
      return;
    }

    if (accion === 'delimage') {
      if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede borrar imágenes.' });
      const numero = resto[resto.length - 1];
      const texto = resto.slice(0, -1).join(' ').trim();
      if (!texto || !/^\d+$/.test(numero || '')) return reply({ text: USO_DELIMAGE });
      const res = resolverPersonalizado(groupJid, texto);
      if (res.ambiguos) return reply({ text: avisoAmbiguo(res.ambiguos) });
      if (!res.p) return reply({ text: avisoNoEncontrado(texto) });
      const total = G.imagenesDe(res.p).length;
      const indice = Number(numero) - 1;
      if (indice < 0 || indice >= total) return reply({ text: `❌ *${res.p.nombre}* tiene ${total} imagen(es). Usa *!gacha listimage* para ver los números.` });
      if (total === 1) return reply({ text: `❌ *${res.p.nombre}* solo tiene una imagen; no se puede dejarla sin imágenes.` });
      G.eliminarImagen(res.p.id, indice);
      return reply({ text: `🗑️ Imagen ${numero} de *${res.p.nombre}* eliminada (quedan ${total - 1}).` });
    }

    if (accion !== 'add') return reply({ text: USO });
    if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede registrar personajes.' });

    const imagen = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
    if (!imagen) return reply({ text: USO_ADD });

    const partes = resto.join(' ').split('|').map(s => s.trim());
    if (partes.length < 4 || partes.length > 5 || !partes[0] || !partes[1] || !partes[3]) return reply({ text: USO_ADD });
    const denominador = G.parseDenominador(partes[4]);
    if (denominador === null) return reply({ text: '❌ La probabilidad debe ser 1/N con N entero mayor o igual a 1 (ej. 1/100).' });
    if (G.personalizadosConNombre(partes[0]).length) return reply({ text: `❌ Ya existe una waifu personalizada llamada *${partes[0]}*. Bórrala antes con *!gacha del* si quieres reemplazarla.` });
    if (!G.probabilidadCabe(denominador, null)) return reply({ text: '❌ Esa probabilidad hace que las personalizadas sumen más del 100 %. Baja el valor de N.' });
    const aleatorio = partes[2].toLowerCase() === 'random';
    const valor = aleatorio ? Math.floor(Math.random() * 10000) + 1 : Number(partes[2]);
    if (!aleatorio && (!Number.isInteger(valor) || valor < 0)) return reply({ text: '❌ El valor debe ser un número entero mayor o igual a 0, o *random*.' });

    let buffer;
    try {
      buffer = await U.downloadImageBuffer(imagen);
    } catch (e) {
      console.error('[GACHA-ADD]', e.message);
      return reply({ text: '❌ No pude descargar la imagen.' });
    }
    const p = G.crear({ nombre: partes[0], fuente: partes[1], valor, genero: partes[3], denominador }, buffer);
    return reply({ text: `✅ *${p.nombre}* agregada al gacha (valor ${p.valor}, probabilidad 1/${denominador}).` });
  },
};
