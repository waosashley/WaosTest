const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'miku',
  nombre: 'Hatsune Miku',
  origen: 'cantante virtual de Vocaloid',
  voz: 'acc8237220d8470985ec9be6c4c480a9', // "Hatsune Miku (Text To Speech)", voz pública de fish.audio
});
