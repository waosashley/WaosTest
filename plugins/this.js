// Vuelca en los logs la estructura del mensaje citado (tipo, autor, ids y contenido) para entender cómo viene en Baileys
function replacer(_, valor) {
  if (Buffer.isBuffer(valor) || valor instanceof Uint8Array) return `<bytes ${valor.length}>`;
  if (typeof valor === 'bigint') return valor.toString();
  return valor;
}

module.exports = {
  name: 'this',
  run: async ({ msg, groupJid, senderJid, reply }) => {
    const ctx = msg.message?.extendedTextMessage?.contextInfo
      || msg.message?.interactiveResponseMessage?.contextInfo;
    const q = ctx?.quotedMessage;
    if (!q) return reply({ text: 'Uso: responde a un mensaje con !this' });

    const tipo = Object.keys(q).find(k => k !== 'messageContextInfo') || 'desconocido';
    console.log('[THIS] ─── Mensaje citado ───');
    console.log(`[THIS] Grupo: ${groupJid} | Quien usa !this: ${senderJid}`);
    console.log(`[THIS] Tipo: ${tipo}`);
    console.log(`[THIS] Autor citado (participant): ${ctx.participant}`);
    console.log(`[THIS] stanzaId: ${ctx.stanzaId}`);
    console.log(`[THIS] Mencionados: ${JSON.stringify(ctx.mentionedJid || [])}`);
    console.log(`[THIS] Contenido: ${JSON.stringify(q[tipo], replacer, 2)}`);
    console.log('[THIS] Estructura completa de quotedMessage:');
    console.log(JSON.stringify(q, replacer, 2));
    console.log('[THIS] ───────────────────────');
  },
};
