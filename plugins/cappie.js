const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'cappie',
  nombre: 'Cappie',
  origen: 'una de las Mitas del juego MiSide',
  voz: '34e94df05f314f489d44eef69f0f150e', // "mita", voz pública en español de fish.audio
});
