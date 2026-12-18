const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');
const media = require('../lib/media');

const USO = 'Uso: *!ttmp3 <enlace de TikTok>* → envía el audio del video en MP3.';
const TIMEOUT_MS = 5 * 60 * 1000;
const LIMITE_MB = '50M';
const ES_TIKTOK = /^https?:\/\/([\w-]+\.)*(tiktok\.com|vm\.tiktok\.com)\//i;

// Solo una descarga a la vez para no saturar el VPS.
let ocupado = false;

module.exports = {
  name: 'ttmp3',
  public: true,
  run: async ({ msg, args, reply }) => {
    const url = (args[0] || '').trim();
    if (!ES_TIKTOK.test(url)) return reply({ text: USO });
    if (ocupado) return reply({ text: '⏳ Ya hay una descarga de TikTok en curso, espera a que termine.' });

    ocupado = true;
    const dir = path.join(U.TMP_DIR, `ttmp3-${Date.now()}`);
    try {
      fs.mkdirSync(dir, { recursive: true });
      await media.correrYtdlp([
        '--no-warnings', '--no-playlist', '--no-part', '--max-filesize', LIMITE_MB,
        '-x', '--audio-format', 'mp3', '--audio-quality', '192K',
        '-o', path.join(dir, '%(id)s.%(ext)s'),
        url,
      ], TIMEOUT_MS);
      const ruta = fs.readdirSync(dir).map(f => path.join(dir, f)).find(f => f.endsWith('.mp3'));
      if (!ruta) throw new Error('no se generó el archivo MP3');
      await reply({ audio: fs.readFileSync(ruta), mimetype: 'audio/mpeg', fileName: path.basename(ruta) }, { quoted: msg });
    } catch (e) {
      console.error('[TTMP3]', e.message);
      await reply({ text: `❌ !ttmp3 falló: ${e.message}` });
    } finally {
      ocupado = false;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
};
