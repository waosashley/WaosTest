const U = require('./utils');

// Grupos mencionados con @grupo (WhatsApp los envía como contextInfo.groupMentions)
function gruposMencionados(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  return (ctx?.groupMentions || []).map(g => g.groupJid).filter(Boolean);
}

// Aplica promote/demote en los grupos mencionados que pertenezcan a la misma comunidad que el origen
async function aplicarEnGrupos(sock, origenJid, destinos, target, accion) {
  const comunidadOrigen = await U.comunidadDe(sock, origenJid).catch(() => null);
  const resultado = { ok: [], fallo: [] };
  for (const destino of [...new Set(destinos)]) {
    const comunidad = await U.comunidadDe(sock, destino).catch(() => null);
    if (!comunidadOrigen || comunidad !== comunidadOrigen) {
      resultado.fallo.push({ destino, motivo: 'no pertenece a esta comunidad' });
      continue;
    }
    try {
      await sock.groupParticipantsUpdate(destino, [target], accion);
      resultado.ok.push(destino);
    } catch (e) {
      resultado.fallo.push({ destino, motivo: e.message });
    }
  }
  return resultado;
}

function resumen(resultado, accion, target) {
  const texto = accion === 'promote'
    ? `👑 @${U.userNum(target)} ahora es admin`
    : `⬇️ @${U.userNum(target)} ya no es admin`;
  const lineas = [];
  if (resultado.ok.length) lineas.push(`${texto} en ${resultado.ok.length} grupo(s).`);
  for (const f of resultado.fallo) lineas.push(`❌ ${f.destino}: ${f.motivo}`);
  return { text: lineas.join('\n'), mentions: [target] };
}

module.exports = { gruposMencionados, aplicarEnGrupos, resumen };
