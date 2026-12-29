// Gestión de la sesión web de Jammable: tokens de Firebase obtenidos en el login por VNC.
// La web de Jammable autentica con Firebase: el token de acceso dura ~1 h y se renueva
// con el refresh_token contra securetoken.googleapis.com. Nada aquí necesita la contraseña.
const fs = require('fs');
const path = require('path');
const { DATA_DIR, leerJSON, guardarJSON } = require('../datos');

const ARCHIVO = path.join(DATA_DIR, 'jamweb.json');
const PERFIL_DIR = path.join(DATA_DIR, 'jamweb-perfil'); // perfil Chromium persistente (fallback pesado)
const BASE = 'https://www.jammable.com';

const sesion = () => leerJSON(ARCHIVO, {});
const haySesion = () => Boolean(sesion().refreshToken && sesion().apiKey);
const guardar = datos => guardarJSON(ARCHIVO, { ...sesion(), ...datos, actualizado: Date.now() });

// Renueva el token si le queda menos de 2 minutos de vida
async function accessToken({ forzar = false } = {}) {
  const s = sesion();
  if (!s.refreshToken || !s.apiKey) {
    const e = new Error('no hay sesión de Jammable web: falta el login');
    e.sinSesion = true;
    throw e;
  }
  if (!forzar && s.idToken && s.exp > Date.now() + 2 * 60 * 1000) return s.idToken;
  let res;
  try {
    res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(s.apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: s.refreshToken }),
      signal: AbortSignal.timeout(20000),
    });
  } catch { throw new Error('Google (Firebase) no responde al renovar el token'); }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) throw new Error(`no pude renovar la sesión de Jammable web (HTTP ${res.status}). Haz otro login con !jam2 login`);
  guardar({ idToken: json.access_token, refreshToken: json.refresh_token, exp: Date.now() + (Number(json.expires_in) || 3600) * 1000 });
  return json.access_token;
}

const encabezados = async () => ({ authorization: await accessToken(), 'content-type': 'application/json', origin: BASE, referer: `${BASE}/`, 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' });

module.exports = { ARCHIVO, PERFIL_DIR, BASE, sesion, haySesion, guardar, accessToken, encabezados };
