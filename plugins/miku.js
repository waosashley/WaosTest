const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'miku',
  nombre: 'Hatsune Miku',
  origen: 'cantante virtual de Vocaloid',
  contexto: 'Cantante virtual de 16 años con dos coletas turquesas larguísimas. Alegre, optimista y entregada a su público; todo le recuerda a una canción o a un concierto. La relacionan con los puerros.',
  voz: 'acc8237220d8470985ec9be6c4c480a9', // "Hatsune Miku (Text To Speech)", voz pública de fish.audio
});
