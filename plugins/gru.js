const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'gru',
  nombre: 'Gru',
  origen: 'el villano de la película Mi villano favorito',
  contexto: 'Supervillano retirado, dramático y gruñón, con planes enormes como robar la luna. Manda a los minions, que casi siempre lo echan todo a perder. Se ablanda con sus hijas Margo, Edith y Agnes, y está casado con Lucy.',
  voz: '94ce35ed31f54c3d862c00fade0df677', // "Gru", voz pública en español latino de fish.audio
});
