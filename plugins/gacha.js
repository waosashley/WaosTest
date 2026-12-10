const U = require('../lib/utils');
const G = require('../lib/gacha');

const USO = 'Uso: responde a una imagen con *!gacha add Nombre | Fuente | Valor | Genero*';

module.exports = {
  name: 'gacha',
  public: true,
  run: async ({ msg, groupJid, isOwner, args, reply }) => {
    if (!isOwner) return reply({ text: '🔒 Solo la owner del bot puede registrar personajes.' });
    const [sub, ...resto] = args;
    const accion = sub?.toLowerCase();
    if (accion === 'test') {
      const modo = resto[0]?.toLowerCase();
      if (modo !== 'on' && modo !== 'off') return reply({ text: 'Uso: *!gacha test on/off*' });
      G.setModoTest(modo === 'on');
      return reply({ text: modo === 'on'
        ? '🧪 Modo test activado: la owner no tiene cooldowns en el gacha.'
        : '✅ Modo test desactivado: los cooldowns del gacha vuelven a aplicar.' });
    }
    if (accion !== 'add') return reply({ text: USO });

    const imagen = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
    if (!imagen) return reply({ text: USO });

    const partes = resto.join(' ').split('|').map(s => s.trim());
    if (partes.length !== 4 || !partes[0] || !partes[1] || !partes[3]) return reply({ text: USO });
    const valor = Number(partes[2]);
    if (!Number.isInteger(valor) || valor < 0) return reply({ text: '❌ El valor debe ser un número entero mayor o igual a 0.' });

    let buffer;
    try {
      buffer = await U.downloadImageBuffer(imagen);
    } catch (e) {
      console.error('[GACHA-ADD]', e.message);
      return reply({ text: '❌ No pude descargar la imagen.' });
    }
    const p = G.crear(groupJid, { nombre: partes[0], fuente: partes[1], valor, genero: partes[3] }, buffer);
    return reply({ text: `✅ *${p.nombre}* agregada al gacha (valor ${p.valor}).` });
  },
};
