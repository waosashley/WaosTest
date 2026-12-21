const { AIRich, Toolkit } = require('@qadeer-xtech/rich');

function conSeccionHtml(msg, html) {
  const unified = msg?.message?.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse;
  if (!unified || !unified.data) throw new Error('html: la respuesta no tiene datos unificados');
  const raw = typeof unified.data === 'string' ? Buffer.from(unified.data, 'base64') : Buffer.from(unified.data);
  const json = JSON.parse(raw.toString('utf8'));
  json.sections = [{
    view_model: {
      primitive: {
        __typename: 'GenAIaeacdsnwHtmlPrimitive',
        payload: html,
        trusted_sources: []
      },
      __typename: 'GenAISingleLayoutViewModel'
    }
  }];
  delete json.embedded_screens;
  unified.data = Buffer.from(Toolkit.stringifyEscaped(json));
  return msg;
}

async function enviarHtml(sock, jid, html, { titulo = 'HTML basico:', quoted } = {}) {
  const rich = new AIRich(sock).addText(titulo);
  const msg = conSeccionHtml(await rich.build(jid, quoted ? { quoted } : { forwarded: true }), html);
  await sock.relayMessage(msg.key.remoteJid, msg.message, { messageId: msg.key.id });
  await rich.sendEdit(jid, msg.key.id, { msg: msg.message });
  return msg;
}

module.exports = { enviarHtml, conSeccionHtml };
