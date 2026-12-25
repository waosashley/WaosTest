// La voz de !vladimita con un efecto robótico regulable.
const U = require('../utils');
const { comandoVoz } = require('../voz-fish');
const { filtroRobot, MAX } = require('../voz-robot');

const USO = `Uso: *!test vladimita <número> <texto>*
El número va de 0 (voz normal) a ${MAX} (robot total) y admite decimales.
Ejemplo: *!test vladimita 3.5 Hola, soy Vladimita*
Con emoción: *!test vladimita 3.5 (feliz) Hola*`;

// "3.5 hola", "3,5 hola" o "(3.5) hola"
function separarNivel(texto) {
  const m = texto.trim().match(/^(?:\(\s*(\d+(?:[.,]\d+)?)\s*\)|(\d+(?:[.,]\d+)?)(?=\s|$))\s*([\s\S]*)$/);
  return m && { nivel: Number((m[1] || m[2]).replace(',', '.')), texto: m[3] };
}

async function run(ctx) {
  const pedido = separarNivel(ctx.args.join(' '));
  if (!pedido?.texto) return ctx.reply({ text: U.aPrefijo(USO) });
  if (pedido.nivel > MAX) return ctx.reply({ text: `⚠️ El número va de 0 a ${MAX}.` });
  return comandoVoz({
    name: `test vladimita ${pedido.nivel}`, nombre: 'Vladimita',
    voz: require('../../plugins/vladimita').voz, filtro: filtroRobot(pedido.nivel),
  }).run({ ...ctx, args: pedido.texto.split(' ') });
}

module.exports = Object.assign(run, { separarNivel });
