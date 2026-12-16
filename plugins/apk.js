const { consultar, PALABRAS_PROHIBIDAS: PROHIBIDAS } = require('../lib/stellarwa');

module.exports = {
  name: 'apk',
  public: true,
  run: async ({ args, reply }) => {
    const query = args.join(' ').trim();
    if (!query) return reply({ text: 'Uso: *!apk <nombre de la app>*' });
    const normal = query.toLowerCase();
    if (PROHIBIDAS.some(w => normal.includes(w))) return;

    try {
      const { json } = await consultar('/search/apk', { query });
      const app = json.data;
      if (!app?.dl) return reply({ text: `🔎 No encontré un APK para *${query}*.` });

      const info = `📱 *${app.name}*\n📦 ${app.package}\n💾 ${app.size}\n🕒 Actualizado: ${app.lastUpdated}`;
      if (app.banner) {
        try {
          await reply({ image: { url: app.banner }, caption: info });
        } catch (e) {
          console.warn('[APK] banner no enviado:', e.message);
          await reply({ text: info });
        }
      } else {
        await reply({ text: info });
      }

      await reply({
        document: { url: app.dl },
        mimetype: 'application/vnd.android.package-archive',
        fileName: `${app.name}.apk`,
      });
    } catch (e) {
      console.error('[APK]', e.message);
      return reply({ text: `❌ No pude buscar el APK: ${String(e.message || e).slice(0, 160)}` });
    }
  },
};
