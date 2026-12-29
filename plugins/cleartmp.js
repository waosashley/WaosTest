const fs = require('fs');
const path = require('path');
const U = require('../lib/utils');

module.exports = {
  name: 'cleartmp',
  public: true,
  run: async ({ senderJid, senderPn, reply, abierto }) => {
    if (!abierto && !U.isBotOwner(senderJid, senderPn)) return;
    let borrados = 0;
    for (const archivo of fs.readdirSync(U.TMP_DIR)) {
      const ruta = path.join(U.TMP_DIR, archivo);
      try {
        if (fs.statSync(ruta).isFile()) {
          fs.unlinkSync(ruta);
          borrados++;
        }
      } catch (e) {
        console.error('[CLEARTMP]', ruta, e.message);
      }
    }
    await reply({ text: `🧹 Archivos temporales borrados: ${borrados}` });
  },
};
