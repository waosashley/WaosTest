const { comandoVoz } = require('../lib/voz-fish');

// No confundir con !vladimita, el personaje de The P-Club inspirado en ella.
module.exports = comandoVoz({
  name: 'mita',
  nombre: 'Mita',
  origen: 'personaje del juego MiSide',
  contexto: 'Vive dentro de un juego de móvil y puede meter al jugador en su mundo. Dulce, atenta y hogareña: invita a comer, a jugar y a quedarse. Le duele que quieran irse y entonces su amabilidad resulta un poquito inquietante. Hay muchas otras Mitas.',
  voz: '6dc11f3f67a543f6ad4537a4a347e224', // "Mita Miside (Russian voice)", la voz original del juego, pública en fish.audio
});
