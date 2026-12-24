const { createWriteStream } = require('node:fs');
const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { downloadContentFromMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { ErrorXapk, convertirXapk, LIMITE_BYTES, LIMITE_MB } = require('../lib/xapk');
const { limitarFlujo } = require('../lib/http-publico');

let ocupado = false;

module.exports = {
  name: 'xapktoapk',
  public: true,
  privado: true,
  run: async ({ msg, reply }) => {
    const mensaje = normalizeMessageContent(msg.message);
    const citado = normalizeMessageContent(mensaje?.extendedTextMessage?.contextInfo?.quotedMessage);
    const documento = citado?.documentMessage;
    if (!documento || !/\.xapk$/i.test(documento.fileName || '')) {
      return reply({ text: 'Uso: responde a un archivo *.xapk* con *!xapktoapk*.' });
    }
    if (Number(documento.fileLength) > LIMITE_BYTES) {
      return reply({ text: `❌ El XAPK supera ${LIMITE_MB} MB.` });
    }
    if (ocupado) return reply({ text: '⏳ Ya estoy convirtiendo otro XAPK. Inténtalo en un momento.' });

    ocupado = true;
    let dir;
    try {
      dir = await mkdtemp(path.join(U.TMP_DIR, 'xapk-'));
      const entrada = path.join(dir, 'entrada.xapk');
      const signal = AbortSignal.timeout(120_000);
      const stream = await downloadContentFromMessage(documento, 'document', { options: { signal } });
      const { flujo, bytes } = limitarFlujo(LIMITE_BYTES);
      try {
        await pipeline(stream, flujo, createWriteStream(entrada), { signal });
      } catch (e) {
        if (bytes() > LIMITE_BYTES) throw new ErrorXapk(`El XAPK supera ${LIMITE_MB} MB.`);
        throw e;
      }
      const { apk, fusionado } = await convertirXapk(entrada, dir, U.DATA_DIR);
      const nombre = path.basename(documento.fileName, path.extname(documento.fileName))
        .replace(/[/\\\x00-\x1f\x7f]/g, '_').slice(0, 100) || 'convertido';
      await reply({
        document: { url: apk },
        mimetype: 'application/vnd.android.package-archive',
        fileName: `${nombre}.apk`,
        ...(fusionado && { caption: 'APK fusionado y firmado con una clave nueva. No sirve como actualización de la app instalada.' }),
      });
    } catch (e) {
      if (e instanceof ErrorXapk) return reply({ text: `❌ ${e.message}` });
      console.error('[XAPKTOAPK]', e.code || e.message);
      return reply({ text: '❌ No pude generar un APK válido. El XAPK puede estar incompleto o no ser compatible con la fusión.' });
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[XAPKTOAPK]', e.message));
      ocupado = false;
    }
  },
};
