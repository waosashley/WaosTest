const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'sayori',
  nombre: 'Sayori',
  origen: 'Doki Doki Literature Club',
  voz: 'c9d5a91f4e244064a410f339472f8fc7', // "Sayori (DDLC) — Español LATAM – Original", voz pública de fish.audio
});
