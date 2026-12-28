// Constructor de stickers .was (Lottie) con trust_tokens firmados con el SHA256 REAL
// de los archivos TAL CUAL quedan dentro del .was (no del bytes pre-build).
// Basado en el mecanismo verificado de los .was premium de WhatsApp.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const AdmZip = require('adm-zip');

const MIME = { '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp' };

function sha256B64Url(buf) {
  return crypto.createHash('sha256').update(buf).digest('base64url');
}

/** Firma un trust_token: payload fresco con sha256 del bytes FINAL del json. Header+signature se PRESERVAN del template. */
function refirmar(zip, entryName, templateJwt) {
  const blob = zip.readFile(entryName);
  const parts = templateJwt.split('.');
  const pl = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  pl.sticker_file_sha256 = sha256B64Url(blob);
  const header = parts[0];
  const payload = Buffer.from(JSON.stringify(pl, null, 1), 'utf8').toString('base64url');
  zip.updateFile(entryName, Buffer.from(`${header}.${payload}.${parts[2]}`));
}

/**
 * Construye el .was.
 * @param {object} opts { baseFolder, buffer (imagen), mime, output, metadata (objeto overridden), tplJwtAnim, tplJwtSec }
 */
async function buildWas(opts) {
  const { baseFolder, buffer, mime, output, metadata, tplJwtAnim, tplJwtSec } = opts;
  if (!buffer || !mime) throw new Error('buffer y mime requeridos');
  const temp = path.join(os.tmpdir(), `wasb-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`);
  try {
    // copiar plantilla
    fs.cpSync(baseFolder, temp, { recursive: true });
    const animPath = path.join(temp, 'animation', 'animation.json');
    const secPath  = path.join(temp, 'animation', 'animation_secondary.json');

    // 1. inyectar imagen (data URI) en assets del animation.json
    const anim = JSON.parse(fs.readFileSync(animPath, 'utf8'));
    const asset = (anim.assets || []).find(a => typeof a?.p === 'string' && a.p.startsWith('data:image/'));
    if (asset) {
      asset.p = `data:${mime};base64,${buffer.toString('base64')}`;
    }
    fs.writeFileSync(animPath, JSON.stringify(anim));   // compacto (match premium)

    // 2. metadata: compacta
    if (metadata) {
      fs.writeFileSync(path.join(temp, 'animation', 'animation.json.overridden_metadata'), JSON.stringify(metadata));
    }

    // 3. calcular bytes FINALES de cada json (tal cual irán dentro del .was)
    const animBytes = fs.readFileSync(animPath);
    const secBytes  = fs.readFileSync(secPath);
    const metaBytes = fs.existsSync(path.join(temp,'animation','animation.json.overridden_metadata'))
        ? fs.readFileSync(path.join(temp,'animation','animation.json.overridden_metadata'))
        : null;

    // 4. firmar trust tokens CONTRA los bytes finales
    const firmar = (templateJwt, blob) => {
      if (!templateJwt) return null;
      const parts = templateJwt.split('.');
      const pl = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      pl.sticker_file_sha256 = sha256B64Url(blob);
      const payload = Buffer.from(JSON.stringify(pl, null, 1), 'utf8').toString('base64url');
      return Buffer.from(`${parts[0]}.${payload}.${parts[2]}`);
    };
    const tokAnim = firmar(tplJwtAnim, animBytes);
    const tokSec  = firmar(tplJwtSec, secBytes);

    // 5. escribir zip con en el ORDEN del premium: anim, sec, trustAnim, trustSec, metadata
    const zip = new AdmZip();
    zip.addFile('animation/animation.json', animBytes);
    zip.addFile('animation/animation_secondary.json', secBytes);
    if (tokAnim) zip.addFile('animation/animation.json.trust_token', tokAnim);
    if (tokSec) zip.addFile('animation/animation_secondary.json.trust_token', tokSec);
    if (metaBytes) zip.addFile('animation/animation.json.overridden_metadata', metaBytes);
    zip.writeZip(output);
    return output;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { buildWas, sha256B64Url };
