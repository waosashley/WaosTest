const { comandoVoz } = require('../lib/voz-fish');

// Es otro personaje: no confundir con !monika.
module.exports = comandoVoz({
  name: 'monica',
  nombre: 'Monica',
  voz: 'a006a6dd8728498e97c4ad63ddd9a249', // "Monica (P Club)", voz pública de fish.audio
});
