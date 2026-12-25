const { comandoVoz } = require('../lib/voz-fish');

// !saori ya es el comando del sticker con globo.
module.exports = comandoVoz({
  name: 'saorivoz',
  nombre: 'Saori',
  voz: '90227730d8d347b6a3d6ec5a9c78ae8d', // "Saori (Estudio Garabato) — Español LATAM", voz pública de fish.audio
});
