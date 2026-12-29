const U = require('../lib/utils');
const { enviarEnlace } = require('../lib/boton-enlace');
const Lienzo = require('../lib/lienzo');

const hace = ms => { const m = Math.floor(ms / 60e3), de = (n, uno, varios) => `hace ${n} ${n === 1 ? uno : varios}`; return m < 1 ? 'hace un momento' : m < 60 ? de(m, 'minuto', 'minutos') : m < 1440 ? de(Math.floor(m / 60), 'hora', 'horas') : de(Math.floor(m / 1440), 'día', 'días'); };
const quien = p => (p.n ? `*${p.n}*` : 'alguien sin nombre');

async function status({ sock, msg, groupJid }, responder) {
  const q = await Lienzo.comoVa(); if (!q) return responder('⚠️ El lienzo no está disponible ahora. La dueña puede revisarlo con !dominio.');
  if (!q.foto) return responder('🎨 El lienzo todavía está vacío. Entra con !lienzo y estrénalo.');
  const [ultimo, ...otros] = q.ultimos, texto = `🎨 *Así va el lienzo*\n\n🖌️ Último trazo: ${ultimo ? `${hace(ultimo.hace)}, de ${quien(ultimo)}` : 'no hay registro'}\n👥 Dentro ahora: ${q.dentro || 'nadie'}${otros.length ? `\n\n🕒 *También pintaron*\n${otros.map(p => `• ${quien(p)}, ${hace(p.hace)}`).join('\n')}` : ''}\n\nPara pintar: !lienzo`;
  await sock.sendMessage(groupJid, { image: q.foto, mimetype: 'image/jpeg', caption: U.aPrefijo(texto) }, { quoted: msg });
}

// Enlace para entrar al lienzo comunitario. Se pide una vez por aparato: después la página recuerda a cada quien.
module.exports = {
  name: 'lienzo',
  aliases: ['mural'],
  public: true,
  segundoPlano: true,
  run: async ({ sock, msg, groupJid, senderJid, senderPn, args, reply, subbot }) => {
    const responder = texto => reply({ text: U.aPrefijo(texto), linkPreview: null });
    const enGrupo = groupJid.endsWith('@g.us');
    try {
      if (/^(status|estado)$/i.test(args?.[0] || '')) return await status({ sock, msg, groupJid }, responder);
      const persona = await Lienzo.identificar([senderJid, senderPn], sock);
      if (!persona) return responder('⚠️ No pude identificar tu cuenta. Prueba otra vez en un momento.');
      const r = await Lienzo.enlace(persona, msg.pushName);
      if (!r) return responder('⚠️ El lienzo necesita una dirección fija y ahora no está disponible. La dueña puede revisarla con !dominio.');
      if (r.vetado) return responder('⛔ Ya no puedes entrar al lienzo.');
      const texto = `🎨 *Lienzo de la comunidad*\n${r.url}\n\nEs un dibujo gigante que nunca se borra. Todo el mundo pinta a la vez y ves los trazos en vivo.\n\n⏱️ Este enlace sirve una sola vez y caduca en 10 minutos. Después, ese aparato te recuerda: guarda la página y entra cuando quieras.\n⚠️ No lo reenvíes: quien lo abra pintaría con tu nombre. Cada quien pide el suyo con !lienzo.${enGrupo ? '\n\n🤫 Este mensaje solo lo puedes ver tú' : ''}`;
      if (subbot && !enGrupo) await responder(texto); // en los privados del subbot puede estar leyendo otra persona
      else await enviarEnlace(sock, groupJid, { solo: enGrupo && senderJid, texto, url: r.url, boton: '🎨 Abrir lienzo' });
    } catch (e) {
      console.error('[LIENZO]', e.message);
      return responder('❌ No se pudo abrir el lienzo. Prueba otra vez en un momento.');
    }
  },
};
