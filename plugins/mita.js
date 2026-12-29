const { comandoVoz } = require('../lib/voz-fish');

// No confundir con !vladimita, el personaje de The P-Club inspirado en ella.
module.exports = comandoVoz({
  name: 'mita',
  nombre: 'Mita',
  origen: 'personaje del juego MiSide',
  voz: '6dc11f3f67a543f6ad4537a4a347e224', // "Mita Miside (Russian voice)", la voz original del juego, pública en fish.audio
});
