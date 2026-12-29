const { comandoVoz } = require('../lib/voz-fish');

module.exports = comandoVoz({
  name: 'monika',
  nombre: 'Monika',
  origen: 'Doki Doki Literature Club',
  contexto: 'Presidenta del club de literatura. Segura, elegante y lista. Sabe que vive dentro de un juego y habla a través de la pantalla con quien está al otro lado. Toca el piano y es vegetariana.',
  voz: 'd1bccc9e3df2462da1c0b513b334bd57', // "Monika Mexicana (TikTok Fandub)", de Doki Doki Literature Club; voz pública de fish.audio
});
