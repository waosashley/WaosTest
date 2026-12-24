const { createWriteStream } = require('node:fs');
const { mkdtemp, rm, stat, unlink } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { downloadContentFromMessage, normalizeMessageContent } = require('@whiskeysockets/baileys');
const U = require('../lib/utils');
const { ErrorXapk, convertirXapk, espacioXapk, SIN_ESPACIO } = require('../lib/xapk');

const AYUDA = '*!xapktoapk 1* — Extrae el APK único sin modificar su firma.\n'
  + '*!xapktoapk 2* — Fusiona los APK divididos y firma el resultado con una clave nueva.\n'
  + '*!xapktoapk help* — Muestra esta ayuda.\n\n'
  + 'Para convertir, responde a un archivo *.xapk*. Los XAPK con OBB deben instalarse como XAPK.';

let ocupado = false;

async function descargar(documento, entrada, dir) {
  const disponible = await espacioXapk(dir);
  if (!disponible || Number(documento.fileLength) > disponible) throw new ErrorXapk(SIN_ESPACIO);

  const control = new AbortController();
  const espera = setTimeout(() => control.abort(), 120_000).unref();
  const { signal } = control;
  try {
    const stream = await downloadContentFromMessage(documento, 'document', { options: { signal } });
    await pipeline(stream, async function* (origen) {
      let restante = disponible;
      let pendiente = 0;
      for await (const chunk of origen) {
        espera.refresh();
        restante -= chunk.length;
        pendiente += chunk.length;
        if (restante < 0) throw new ErrorXapk(SIN_ESPACIO);
        if (pendiente >= 16 * 1024 * 1024) {
          if (await espacioXapk(dir) < chunk.length) throw new ErrorXapk(SIN_ESPACIO);
          pendiente = 0;
        }
        yield chunk;
      }
    }, createWriteStream(entrada), { signal });
  } finally {
    clearTimeout(espera);
  }
}

module.exports = {
  name: 'xapktoapk',
  public: true,
  privado: true,
  run: async ({ msg, args = [], reply }) => {
    const modo = args[0]?.toLowerCase();
    if (args.length !== 1 || !['1', '2'].includes(modo)) return reply({ text: AYUDA });
    const mensaje = normalizeMessageContent(msg.message);
    const citado = normalizeMessageContent(mensaje?.extendedTextMessage?.contextInfo?.quotedMessage);
    const documento = citado?.documentMessage;
    if (/\.apk$/i.test(documento?.fileName || '')) {
      return reply({ text: 'Ese archivo ya es un APK. Para convertir, responde a un archivo *.xapk*.' });
    }
    if (!documento || !/\.xapk$/i.test(documento.fileName || '')) {
      return reply({ text: AYUDA });
    }
    if (ocupado) return reply({ text: '⏳ Ya estoy convirtiendo otro XAPK. Inténtalo en un momento.' });

    ocupado = true;
    let dir;
    try {
      dir = await mkdtemp(path.join(U.TMP_DIR, 'xapk-'));
      const entrada = path.join(dir, 'entrada.xapk');
      await descargar(documento, entrada, dir);
      const { apk, fusionado } = await convertirXapk(entrada, dir, U.DATA_DIR, modo);
      await unlink(entrada);
      const nombre = path.basename(documento.fileName, path.extname(documento.fileName))
        .replace(/[/\\\x00-\x1f\x7f]/g, '_').slice(0, 100) || 'convertido';
      if ((await stat(apk)).size + 32 > await espacioXapk(tmpdir())) throw new ErrorXapk(SIN_ESPACIO);
      try {
        await reply({
          document: { url: apk },
          mimetype: 'application/vnd.android.package-archive',
          fileName: `${nombre}.apk`,
          ...(fusionado && { caption: 'APK fusionado y firmado con una clave nueva. No sirve como actualización de la app instalada.' }),
        }, { mediaUploadTimeoutMs: 600_000 });
      } catch (e) {
        console.error('[XAPKTOAPK] envío:', e.code || e.message);
        return reply({ text: '❌ Se generó el APK, pero no pude enviarlo por WhatsApp. Revisa el tamaño admitido o inténtalo más tarde.' });
      }
    } catch (e) {
      if (e instanceof ErrorXapk) return reply({ text: `❌ ${e.message}` });
      if (e.code === 'ENOSPC') return reply({ text: `❌ ${SIN_ESPACIO}` });
      if (e.name === 'AbortError') return reply({ text: '❌ Se interrumpió la descarga del XAPK. Inténtalo de nuevo.' });
      console.error('[XAPKTOAPK]', e.code || e.message);
      return reply({ text: '❌ No pude generar un APK válido. El XAPK puede estar incompleto o no ser compatible con la fusión.' });
    } finally {
      if (dir) await rm(dir, { recursive: true, force: true }).catch(e => console.error('[XAPKTOAPK]', e.message));
      ocupado = false;
    }
  },
};
