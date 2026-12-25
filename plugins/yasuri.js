const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'yasuri',
  aliases: ['sayuri'],
  nombre: 'Yasuri',
  voz: '1ae6ce727b374f559ef71f8a9158aecd', // "sayuri club p", voz pública de fish.audio
});
