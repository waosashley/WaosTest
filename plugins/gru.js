const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'gru',
  nombre: 'Gru',
  origen: 'el villano de la película Mi villano favorito',
  voz: '94ce35ed31f54c3d862c00fade0df677', // "Gru", voz pública en español latino de fish.audio
});
