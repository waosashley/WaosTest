// Notas de voz con emociones, a partir de Fish Audio.
const { spawn } = require('child_process');
const ff = require('./ffmpeg');
const U = require('./utils');
const { fishTTS, hayClave } = require('./fishaudio');
const { separarEmocion, interpretar } = require('./teto-emocion');

const ETIQUETAS = {
  normal: '', feliz: '[happy, cheerful] ', triste: '[sad, soft voice] ', sorprendida: '[surprised, excited] ',
  asustada: '[scared, trembling voice] ', enojada: '[angry] ',
};
// Así nadie gasta el saldo de Fish Audio con un mensaje enorme.
const MAX_FISH = 2000;

// Convierte a nota de voz lo que `escribir` mande a ffmpeg. Devuelve null si `escribir` devuelve false.
// filtro: efecto opcional, como grafo de filtros de ffmpeg.
async function aOgg(entrada, escribir, filtro) {
  const p = spawn(ff.FFMPEG, ['-v', 'error', ...entrada, '-i', 'pipe:0',
    ...(filtro ? ['-filter_complex', filtro] : []),
    '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-f', 'ogg', 'pipe:1']);
  const trozos = [];
  let err = '';
  p.stdout.on('data', d => trozos.push(d));
  p.stderr.on('data', d => { err += d; });
  p.stdin.on('error', () => {});
  const listo = new Promise((resolve, reject) => {
    p.on('error', reject);
    p.on('close', c => (c === 0 ? resolve(Buffer.concat(trozos)) : reject(new Error(err.trim().slice(0, 200) || 'ffmpeg falló'))));
  });
  listo.catch(() => {});
  try {
    if (await escribir(p.stdin) === false) { p.kill(); return null; }
  } catch (e) {
    p.kill();
    throw e;
  }
  return listo;
}

// lectura: { texto, emocion } o { texto, tono }, con el tono libre y en inglés ("shouting, furious"); voz: id de una voz de fish.audio.
async function vozFish({ texto, emocion, tono }, voz, filtro) {
  const wav = await fishTTS((tono ? `[${tono}] ` : ETIQUETAS[emocion] || '') + texto, { voz });
  // La voz triste va algo más lenta. Lo hace ffmpeg porque el modelo gratis de Fish Audio rechaza cambiar la velocidad.
  const filtros = [emocion === 'triste' && 'atempo=0.92', filtro].filter(Boolean).join(',');
  return aOgg([], stdin => { stdin.end(wav); }, filtros);
}

// Comandos con voz de fish.audio, por nombre. Las escenas de !pclub sacan de aquí a sus invitadas, así que una voz nueva entra sola.
// nombre: el del personaje; origen: de dónde es; contexto: cómo es, para que la IA lo interprete bien en !pclub.
const COMANDOS = new Map();
const registrar = comando => { COMANDOS.set(comando.name, comando); return comando; };

// Comando de texto a nota de voz con una voz de fish.audio, sin voz de respaldo.
function comandoVoz({ name, aliases = [], nombre, origen, contexto, voz, filtro }) {
  return registrar({
    name,
    aliases,
    nombre,
    origen,
    contexto,
    voz,
    filtro,
    public: true,
    ownersSiempre: true, // la dueña y los owners también lo usan en el subbot sin estar en su lista
    run: async ({ sock, groupJid, msg, args, reply, senderJid, senderPn, subbot }) => {
      const { emocion, texto } = separarEmocion(args.join(' '));
      if (!/[\p{L}\p{N}]/u.test(texto)) {
        return reply({ text: U.aPrefijo(`Uso: *!${name} <texto>*\nLa IA elige la emoción, o la eliges tú: *!${name} (triste) <texto>*\nEmociones: feliz, triste, sorprendida, asustada, enojada, normal`) });
      }
      if (texto.length > MAX_FISH) return reply({ text: `⚠️ El texto es muy largo (máx. ${MAX_FISH} caracteres).` });
      const limite = require('./pclub').pasaDelLimite(name, texto, { groupJid, senderJid, senderPn, subbot, msg }); // aquí dentro: pclub.js también carga este archivo
      if (limite) return reply({ text: U.aPrefijo(`⚠️ El texto es muy largo: en este grupo el máximo es de ${limite} palabras (*!pclub limit*).`) });
      if (!ff.FFMPEG) return reply({ text: '❌ ffmpeg no está instalado en el servidor.' });
      if (!hayClave()) return reply({ text: '❌ Falta la variable FISH_API_KEY en el servidor.' });
      try {
        const lectura = emocion ? { emocion, texto } : await interpretar(texto);
        const audio = await vozFish(lectura, voz, filtro);
        await sock.sendMessage(groupJid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg });
      } catch (e) {
        console.error(`[${name.toUpperCase()}]`, e.message);
        await reply({ text: `❌ No pude generar la voz de ${nombre}. (${e.message})` });
      }
    },
  });
}

module.exports = { COMANDOS, registrar, vozFish, aOgg, comandoVoz, MAX_FISH };
