const { comandoVoz } = require('../lib/voz-fish');

const SAORI = require('./saori').voz;
// Adefesia no tiene voz en fish.audio. Comparte actriz con Saori, así que usa la suya un 7 % más aguda y algo más lenta.
const MAS_AGUDA = 'aresample=48000,asetrate=51360,aresample=48000,atempo=0.897';

// Más personajes de The P-Club, con voces públicas de fish.audio subidas por fans.
module.exports = [
  { name: 'vanny', nombre: 'Vanny', voz: '5d3713b743cb4815a0031b91cfb067e3' }, // "Vanny (p-club)"
  { name: 'misi', nombre: 'Misi', voz: '47a26fefe74e435196b512cda8ef8d8a' }, // "Misi p club"
  { name: 'pena', nombre: 'Pe-Na', voz: '3cdf820425cb47709db8365c35dce1b3' }, // "P-ena P-club V2"
  { name: 'penaandina', nombre: 'Pe-Na (andina)', voz: '8997daa7af1f491fb9a1676c7455956c' }, // "P-ena P-club"; provisional, falta confirmar que sea su lado andino
  { name: 'luismiguela', nombre: 'Luis Miguela', voz: '5c53502310424ce1bccceeb8a2f25038' }, // "Luis Miguela P-Club V2"
  { name: 'papitas', nombre: 'Papitas', voz: 'f633bd925aa545e3a9dd9a54f7c40f06' }, // "PAPITASV2"
  { name: 'adefesia', nombre: 'Adefesia', voz: SAORI, filtro: MAS_AGUDA },
].map(comandoVoz);
