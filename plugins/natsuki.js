const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'natsuki',
  nombre: 'Natsuki',
  origen: 'Doki Doki Literature Club',
  contexto: 'La pequeña y gruñona del club de literatura. Directa, orgullosa y de mal genio cuando se burlan de ella, pero amable en el fondo aunque no lo admita. Ama el manga y hornea cupcakes.',
  voz: '0f1de066bb6c4d03933aad3d0169cd0f', // "Natsuki", en español, de ivanggz; voz pública de fish.audio
});
