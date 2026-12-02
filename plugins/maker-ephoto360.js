// Efectos de texto (ephoto360) portados de GataBot-MD (plugins/marker-ephoto360.js).
// Claves por variable de entorno: LOLHUMAN_APIKEY (api.lolhuman.xyz) y VIOLETICS_APIKEY (violetics.pw).
const LOL = 'https://api.lolhuman.xyz/api/';
const VIO = 'https://violetics.pw/api/ephoto360/';

// param: nombre del parámetro que recibe el texto; key: clave a usar
const ENDPOINTS = {
  logohacker: { url: LOL + 'ephoto1/anonymhacker', key: 'LOLHUMAN_APIKEY' },
  aovwallpaper: { url: LOL + 'ephoto1/aovwall', key: 'LOLHUMAN_APIKEY' },
  logofreefire: { url: LOL + 'ephoto1/freefire', key: 'LOLHUMAN_APIKEY' },
  link1: { url: LOL + 'creator1/affect', key: 'LOLHUMAN_APIKEY', param: 'img' },
  meme1: { url: LOL + 'meme4', key: 'LOLHUMAN_APIKEY' },
  meme2: { url: LOL + 'creator/kannagen', key: 'LOLHUMAN_APIKEY' },
  boom: { url: VIO + 'boom-comic', key: 'VIOLETICS_APIKEY' },
  graffiticartoon: { url: VIO + 'cartoon-graffiti', key: 'VIOLETICS_APIKEY' },
  girlgamer: { url: VIO + 'cute-girl-gamer', key: 'VIOLETICS_APIKEY' },
  firework: { url: VIO + 'firework-effect', key: 'VIOLETICS_APIKEY' },
  cardchristmas: { url: VIO + 'card-christmas', key: 'VIOLETICS_APIKEY' },
  flowercard: { url: VIO + 'flower-card', key: 'VIOLETICS_APIKEY' },
  gold: { url: VIO + 'gold-effect', key: 'VIOLETICS_APIKEY' },
  handlove: { url: VIO + 'hand-love', key: 'VIOLETICS_APIKEY' },
  heartcup: { url: VIO + 'heart-cup', key: 'VIOLETICS_APIKEY' },
  heartflashlight: { url: VIO + 'heart-flashlight', key: 'VIOLETICS_APIKEY' },
  birthdaycake: { url: VIO + 'birthday-cake', key: 'VIOLETICS_APIKEY' },
  birthdaycake2: { url: VIO + 'birthday-cake10', key: 'VIOLETICS_APIKEY' },
  birthdaycake3: { url: VIO + 'birthday-cake2', key: 'VIOLETICS_APIKEY' },
  facebooksilverplay: { url: VIO + 'facebook-silver-play-button', key: 'VIOLETICS_APIKEY' },
  facebooksilverplay2: { url: VIO + 'facebook-gold-play-button', key: 'VIOLETICS_APIKEY' },
  neonsantin: { url: VIO + 'neon-satin', key: 'VIOLETICS_APIKEY' },
  womenday: { url: VIO + 'women-day', key: 'VIOLETICS_APIKEY' },
  summerysand: { url: VIO + 'summerysand', key: 'VIOLETICS_APIKEY' },
  wetglass: { url: VIO + 'wet-glass', key: 'VIOLETICS_APIKEY' },
  mylove: { url: VIO + 'my-love', key: 'VIOLETICS_APIKEY' },
  pikachu: { url: VIO + 'pikachu', key: 'VIOLETICS_APIKEY' },
  logochristmas: { url: VIO + 'christmas-snow', key: null, fixedKey: 'beta' },
};

const COMANDOS = Object.keys(ENDPOINTS);

module.exports = {
  name: COMANDOS[0],
  aliases: COMANDOS.slice(1),
  public: true,
  run: async ({ sock, groupJid, msg, command, args, reply }) => {
    const cfg = ENDPOINTS[command];
    if (!cfg) return;

    const texto = args.join(' ').split('|')[0];
    if (!texto) return reply({ text: `✏️ Escribe un texto: *!${command} tu texto*` });

    const apikey = cfg.fixedKey || process.env[cfg.key];
    if (!apikey) return reply({ text: `❌ Falta la variable de entorno ${cfg.key} para usar !${command}.` });

    await reply({ text: '⏳ Generando, puede tardar un poco...' });
    try {
      const params = new URLSearchParams({ apikey, [cfg.param || 'text']: texto });
      await sock.sendMessage(groupJid, { image: { url: `${cfg.url}?${params}` }, caption: `🔆 *${command}*` }, { quoted: msg });
    } catch (e) {
      await reply({ text: `❌ Algo salió mal al generar la imagen. (${e.message})` });
    }
  },
};
