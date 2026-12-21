const { AIRich, Toolkit } = require('@qadeer-xtech/rich');

const URL_LIBRERIA = 'https://qadeer-ai-pannel.vercel.app';
const FUENTES_LIBRERIA = ['qadeer-ai-pannel.vercel.app'];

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

async function enviarJuegoPantallaCompleta(sock, jid, { html, pestana, titulo, quoted }) {
  const rich = new AIRich(sock).addText(titulo);
  const msg = await rich.build(jid, quoted ? { quoted } : { forwarded: true });
  const unified = msg?.message?.botForwardedMessage?.message?.richResponseMessage?.unifiedResponse;
  if (!unified || !unified.data) throw new Error('juego: la respuesta no tiene datos unificados');
  const raw = typeof unified.data === 'string' ? Buffer.from(unified.data, 'base64') : Buffer.from(unified.data);
  const json = JSON.parse(raw.toString('utf8'));
  json.embedded_screens = [{
    title: 'Preview',
    content: [{
      __typename: 'FOAIDNixelButtonSheets',
      tabs: [{
        id: 'tab_0',
        tab_header: pestana,
        sections: [{
          __typename: 'GenAIUnifiedResponseSection',
          view_model: {
            __typename: 'GenAISingleLayoutViewModel',
            primitive: {
              __typename: 'GenAIaeacdsnwHtmlPrimitive',
              payload: html,
              url: URL_LIBRERIA,
              trusted_sources: FUENTES_LIBRERIA
            }
          }
        }],
        step_entries: []
      }]
    }]
  }];
  unified.data = Buffer.from(Toolkit.stringifyEscaped(json));
  await sock.relayMessage(msg.key.remoteJid, msg.message, { messageId: msg.key.id });
  await rich.sendEdit(jid, msg.key.id, { msg: msg.message });
  return msg;
}

module.exports = { enviarHtml, conSeccionHtml, enviarJuegoPantallaCompleta };
