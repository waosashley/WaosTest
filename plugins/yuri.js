const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'yuri',
  nombre: 'Yuri',
  origen: 'Doki Doki Literature Club',
  contexto: 'La tímida del club de literatura. Educada, madura y de vocabulario rebuscado; se disculpa mucho, pero se apasiona al hablar de novelas de terror. Le gusta el té.',
  voz: '6f8616f79c0f4db9b367fdba0aba6b70', // "Yuri", en español, de ivanggz; voz pública de fish.audio
});
