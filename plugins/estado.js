// Páginas de estado oficiales (Atlassian Statuspage) que expone /api/v2/status.json
const SERVICIOS = {
  github: 'https://www.githubstatus.com',
  cloudflare: 'https://www.cloudflarestatus.com',
  openai: 'https://status.openai.com',
  discord: 'https://discordstatus.com',
};

const ICONOS = { none: '🟢', minor: '🟡', major: '🟠', critical: '🔴', maintenance: '🔧' };
const TIMEOUT_MS = 10000;

module.exports = {
  name: 'estado',
  public: true,
  run: async ({ args, reply }) => {
    const clave = (args[0] || '').toLowerCase();
    if (!clave) {
      return reply({ text: `Uso: *!estado <servicio>*\nServicios: ${Object.keys(SERVICIOS).join(', ')}` });
    }
    const base = SERVICIOS[clave];
    if (!base) {
      return reply({ text: `❌ Servicio desconocido. Disponibles: ${Object.keys(SERVICIOS).join(', ')}` });
    }

    try {
      const res = await fetch(`${base}/api/v2/status.json`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { page, status } = await res.json();
      const icono = ICONOS[status.indicator] || '⚪';
      return reply({ text: `${icono} *${page.name}*: ${status.description}\n🔗 ${page.url}` });
    } catch (e) {
      return reply({ text: `❌ No pude consultar el estado de *${clave}*: ${e.message}` });
    }
  },
};
