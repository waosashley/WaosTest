const { createHash } = require('node:crypto');

// Entrar con Discord, sin bot: la persona acepta en la página de Discord y de ahí solo se saca quién es. Su permiso se devuelve al momento.
const WEB = 'https://discord.com', API = `${WEB}/api/v10`, CDN = 'https://cdn.discordapp.com', DIA = 24 * 3600e3, ID = /^\d{17,20}$/;
const esDe = u => /^dc[0-9a-f]{16}$/.test(u), codigo = id => `dc${createHash('sha256').update(`discord:${id}`).digest('hex').slice(0, 16)}`; // los de WhatsApp son 16 letras, sin el «dc»
const nacio = id => Number(BigInt(id) >> 22n) + 1420070400000; // la fecha va dentro del propio id

function crear(pedir = fetch) {
  const api = async (ruta, o = {}) => { const r = await pedir(ruta.startsWith('http') ? ruta : `${API}${ruta}`, { ...o, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw Object.assign(new Error(`Discord respondió ${r.status}`), { estado: r.status }); return r; };
  const conClave = (c, datos) => ({ method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${c.id}:${c.secreto}`).toString('base64')}` }, body: new URLSearchParams(datos) });
  const soltar = (c, token) => api('/oauth2/token/revoke', conClave(c, { token, token_type_hint: 'access_token' })).catch(() => {});
  const direccion = (c, vuelta, estado) => `${WEB}/oauth2/authorize?${new URLSearchParams({ response_type: 'code', client_id: c.id, scope: c.servidor ? 'identify guilds' : 'identify', redirect_uri: vuelta, state: estado, prompt: 'none' })}`;
  // Quién es, o { no: 'edad' | 'servidor' } si no cumple
  async function quien(c, code, vuelta, ahora) {
    const { access_token: t } = await (await api('/oauth2/token', conClave(c, { grant_type: 'authorization_code', code, redirect_uri: vuelta }))).json(), yo = { headers: { Authorization: `Bearer ${t}` } };
    try {
      const p = await (await api('/users/@me', yo)).json(); if (!ID.test(p.id)) throw new Error('Discord no dijo quién es'); if (ahora - nacio(p.id) < (c.dias || 0) * DIA) return { no: 'edad' };
      if (c.servidor && !(await (await api('/users/@me/guilds', yo)).json()).some(g => g.id === c.servidor)) return { no: 'servidor' };
      return { u: codigo(p.id), id: p.id, nombre: p.global_name || p.username, usuario: p.username, foto: /^\w{1,64}$/.test(p.avatar || '') ? p.avatar : '' };
    } finally { soltar(c, t); }
  }
  const foto = async (id, f) => Buffer.from(await (await api(`${CDN}/avatars/${id}/${f}.png?size=160`)).arrayBuffer());
  // ¿Valen estas claves? Se pide un permiso de prueba, que no toca a nadie más
  async function probar(c) { try { soltar(c, (await (await api('/oauth2/token', conClave(c, { grant_type: 'client_credentials', scope: 'identify' }))).json()).access_token); return true; } catch (e) { if ([400, 401].includes(e.estado)) return false; throw e; } }
  // El servidor se puede poner con su id o con un enlace de invitación
  async function servidorDe(x) { if (ID.test(x)) return { id: x, n: '' }; const m = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]{2,40})/i.exec(x); if (!m) return null; try { const g = (await (await api(`/invites/${m[1]}`)).json()).guild; return ID.test(g?.id) ? { id: g.id, n: String(g.name || '').slice(0, 60) } : null; } catch (e) { if (e.estado === 404) return null; throw e; } }
  return { direccion, quien, foto, probar, servidorDe };
}
module.exports = { crear, esDe, codigo, nacio, ID };
