const CATBOX_TIMEOUT_MS = 30000;

async function subirACatbox(buffer, mime, ext) {
  const form = new FormData();
  form.append('fileToUpload', new Blob([buffer], { type: mime }), `tmp.${ext}`);
  form.append('reqtype', 'fileupload');
  const res = await fetch('https://catbox.moe/user/api.php', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(CATBOX_TIMEOUT_MS),
  });
  const texto = (await res.text()).trim();
  if (!texto.startsWith('https://files.catbox.moe/')) throw new Error('Catbox no devolvió una URL');
  return texto;
}

async function subirATmpfiles(buffer, mime, ext) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), `tmp.${ext}`);
  const res = await fetch('https://tmpfiles.org/api/v1/upload', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(CATBOX_TIMEOUT_MS),
  });
  const texto = await res.text();
  let json;
  try { json = JSON.parse(texto); } catch { throw new Error(`tmpfiles respondió HTTP ${res.status} sin JSON`); }
  const url = json?.data?.url;
  if (json?.status !== 'success' || !url?.startsWith('https://tmpfiles.org/')) throw new Error('tmpfiles no devolvió una URL');
  return url.replace('https://tmpfiles.org/', 'https://tmpfiles.org/dl/');
}

// Sube un archivo y devuelve una URL pública. Catbox primero; si falla, tmpfiles.org.
module.exports = async function subirArchivo(buffer, mime = 'image/jpeg', ext = 'jpg') {
  try {
    return await subirACatbox(buffer, mime, ext);
  } catch (e) {
    return subirATmpfiles(buffer, mime, ext);
  }
};
