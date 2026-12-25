const { comandoVoz } = require('../lib/voz-fish');
const { filtroRobot } = require('../lib/voz-robot');

module.exports = comandoVoz({
  name: 'vladimita',
  nombre: 'Vladimita',
  voz: '8ef23519b6314cf984fe494ba6bb182d', // "Monika (DDLC)", en inglés; voz pública de fish.audio
  filtro: filtroRobot(3.5), // de 0 (normal) a 10 (robot total)
});
