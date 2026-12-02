// Utilidades compartidas por los plugins maker (portados de GataBot-MD).
const FALLBACK_AVATAR = 'https://telegra.ph/file/24fa902ead26340f3df2c.png';

async function avatarDe(sock, jid) {
  return sock.profilePictureUrl(jid, 'image').catch(() => FALLBACK_AVATAR);
}

function someRandomApi(endpoint, params) {
  return `https://some-random-api.com/canvas/${endpoint}?${new URLSearchParams(params)}`;
}

module.exports = { avatarDe, someRandomApi };
