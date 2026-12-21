const RESUMEN =
  '╰☆☆ Estructura del mensaje ☆☆╮\n\n' +
  '> ◈ ID: *3EB04BD600069CF11E16DF*\n' +
  '> ◈ Envoltorios: *botForwardedMessage*\n' +
  '> ◈ Contenido: *richResponseMessage*\n' +
  '> ◈ messageContextInfo: *sí*\n' +
  '> ◈ Fuente: *original recuperado por ID (la cita llegó aplanada)*\n\n' +
  '✧ *AIRich / HTML*\n' +
  '> ◈ Título: *BlackAsta · testmsg*\n' +
  '> ◈ Etiqueta: *HTML basico:*\n' +
  '> ◈ response_id: *3c5b66f6-b383-4157-bfd6-c4f14ddfd19c*\n' +
  '> ◈ Secciones: *1* · GenAIaeacdsnwHtmlPrimitive\n' +
  '> ◈ HTML: *1007 bytes*';

const JSON_PAYLOAD = `{
 "messageContextInfo": {
  "deviceListMetadata": {},
  "deviceListMetadataVersion": 2,
  "botMetadata": {
   "messageDisclaimerText": "BlackAsta · testmsg",
   "richResponseSourcesMetadata": {},
   "botResponseID": "44d89ae4-ddf7-4742-8b44-8a424216bf16",
   "verificationMetadata": {
    "proofs": [
     {
      "version": 1,
      "useCase": 1,
      "signature": "<verificación 90 caracteres>",
      "certificateChain": "<verificación 2111 caracteres>"
     }
    ]
   }
  }
 },
 "botForwardedMessage": {
  "message": {
   "richResponseMessage": {
    "messageType": 1,
    "submessages": [
     {
      "messageType": 2,
      "messageText": "HTML basico:"
     }
    ],
    "unifiedResponse": {
     "data": {
      "response_id": "3c5b66f6-b383-4157-bfd6-c4f14ddfd19c",
      "sections": [
       {
        "view_model": {
         "primitive": {
          "__typename": "GenAIaeacdsnwHtmlPrimitive",
          "payload": "<!doctype html><html><head><meta charset=\\"utf-8\\"><meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1\\"><style>body{margin:0;padding:16px;background:#0b0b0f;color:#f2f2f2;font-family:sans-serif}h2{margin:0 0 10px;color:#ff3b4e}button{background:#ff3b4e;color:#fff;border:0;border-radius:10px;padding:10px 14px;font-size:16px;margin:4px 4px 4px 0}details{background:#17171f;border:1px solid #333;border-radius:10px;padding:10px 12px;margin:8px 0}summary{cursor:pointer;font-weight:bold}.caja{background:#17171f;border:1px solid #333;border-radius:10px;padding:12px;margin:8px 0}table{border-collapse:collapse}td,th{border:1px solid #444;padding:6px 10px}pre{background:#000;padding:10px;border-radius:8px;overflow-x:auto}input,select{font-size:16px;padding:8px;border-radius:8px;margin:4px 0;width:100%;box-sizing:border-box}a{color:#ff8090}</style></head><body><h2>HTML basico</h2><p>Tarjeta AIRich con documento HTML, como los juegos de produccion: hay que tocar para abrirla.</p></body></html>",
          "trusted_sources": []
         },
         "__typename": "GenAISingleLayoutViewModel"
        }
       }
      ]
     }
    },
    "contextInfo": {
     "forwardingScore": 1,
     "isForwarded": true,
     "forwardedAiBotMessageInfo": {
      "botJID": "867051314767696@bot"
     },
     "forwardOrigin": 4
    }
   }
  }
 }
}`;

const HTML_RAW =
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:16px;background:#0b0b0f;color:#f2f2f2;font-family:sans-serif}h2{margin:0 0 10px;color:#ff3b4e}button{background:#ff3b4e;color:#fff;border:0;border-radius:10px;padding:10px 14px;font-size:16px;margin:4px 4px 4px 0}details{background:#17171f;border:1px solid #333;border-radius:10px;padding:10px 12px;margin:8px 0}summary{cursor:pointer;font-weight:bold}.caja{background:#17171f;border:1px solid #333;border-radius:10px;padding:12px;margin:8px 0}table{border-collapse:collapse}td,th{border:1px solid #444;padding:6px 10px}pre{background:#000;padding:10px;border-radius:8px;overflow-x:auto}input,select{font-size:16px;padding:8px;border-radius:8px;margin:4px 0;width:100%;box-sizing:border-box}a{color:#ff8090}</style></head><body><h2>HTML basico</h2><p>Tarjeta AIRich con documento HTML, como los juegos de produccion: hay que tocar para abrirla.</p></body></html>';

// Construye el nodo proto de richResponseMessage (sin firma de Meta: solo para probar si el cliente lo acepta)
function construirRich() {
  return {
    messageContextInfo: {
      deviceListMetadata: {},
      deviceListMetadataVersion: 2,
      botMetadata: {
        messageDisclaimerText: 'BlackAsta · testmsg',
        richResponseSourcesMetadata: {},
        botResponseID: '44d89ae4-ddf7-4742-8b44-8a424216bf16',
      },
    },
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          messageType: 1,
          submessages: [{ messageType: 2, messageText: 'HTML basico:' }],
          unifiedResponse: {
            data: {
              response_id: '3c5b66f6-b383-4157-bfd6-c4f14ddfd19c',
              sections: [{
                view_model: {
                  primitive: {
                    __typename: 'GenAIaeacdsnwHtmlPrimitive',
                    payload: HTML_RAW,
                    trusted_sources: [],
                  },
                  __typename: 'GenAISingleLayoutViewModel',
                },
              }],
            },
          },
          contextInfo: {
            forwardingScore: 1,
            isForwarded: true,
            forwardedAiBotMessageInfo: { botJID: '867051314767696@bot' },
            forwardOrigin: 4,
          },
        },
      },
    },
  };
}

module.exports = {
  name: 'test2',
  public: true,
  run: async ({ args, sock, groupJid, reply }) => {
    const modo = (args[0] || '').toLowerCase();
    if (modo === 'send') {
      try {
        await sock.relayMessage(groupJid, construirRich(), {});
        await reply({ text: '✅ relayMessage enviado (sin firma). Revisa si el cliente lo muestra o da error.' });
      } catch (e) {
        await reply({ text: '❌ relayMessage falló: ' + e.message });
      }
      return;
    }
    await reply({ text: RESUMEN });
    await reply({ text: '```' + JSON_PAYLOAD + '```' });
    await reply({ text: '```' + HTML_RAW + '```' });
  },
};
