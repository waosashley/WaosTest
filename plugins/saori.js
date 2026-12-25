const { comandoVoz } = require('../lib/voz-fish');

// Personaje de The P-Club: no confundir con !sayori. El sticker con globo es !saoristicker.
module.exports = comandoVoz({
  name: 'saori',
  nombre: 'Saori',
  voz: '90227730d8d347b6a3d6ec5a9c78ae8d', // "Saori (Estudio Garabato) — Español LATAM", voz pública de fish.audio
});
