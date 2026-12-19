// Genera un txt con la estructura del mensaje citado y lo envía al privado de quien usa el comando
function replacer(_, valor) {
  if (Buffer.isBuffer(valor) || valor instanceof Uint8Array) return `<bytes ${valor.length}>`;
  if (typeof valor === 'bigint') return valor.toString();
  return valor;
}

module.exports = {
  name: 'this',
  run: async ({ sock, msg, groupJid, senderJid, destinoPrivado, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo
      || msg.message?.interactiveResponseMessage?.contextInfo;
    const q = ctx?.quotedMessage;
    if (!q) return reply({ text: 'Uso: responde a un mensaje con !this' });

    const tipo = Object.keys(q).find(k => k !== 'messageContextInfo') || 'desconocido';
    const lineas = [
      '=== Mensaje citado ===',
      `Grupo: ${groupJid}`,
      `Quien usa !this: ${senderJid}`,
      `Tipo: ${tipo}`,
      `Autor citado (participant): ${ctx.participant}`,
      `stanzaId: ${ctx.stanzaId}`,
      `Mencionados: ${JSON.stringify(ctx.mentionedJid || [])}`,
      '',
      '--- Contenido ---',
      JSON.stringify(q[tipo], replacer, 2),
      '',
      '--- Estructura completa de quotedMessage ---',
      JSON.stringify(q, replacer, 2),
    ];
    const buffer = Buffer.from(lineas.join('\n'), 'utf8');

    try {
      await sock.sendMessage(destinoPrivado || senderJid, {
        document: buffer,
        mimetype: 'text/plain',
        fileName: `this-${Date.now()}.txt`,
        caption: '📄 Detalles del mensaje citado',
      });
    } catch (e) {
      console.error('[THIS] No pude enviar el txt al privado:', e.message);
      return reply({ text: '❌ No pude enviarte el txt al privado. Escríbeme primero por privado y vuelve a intentarlo.' });
    }
    console.log(`[THIS] Txt enviado a ${senderJid} (tipo: ${tipo}, stanzaId: ${ctx.stanzaId})`);
    return reply({ text: '📄 Te envié los detalles por privado.' });
  },
};
