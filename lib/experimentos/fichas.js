const { mkdtemp, writeFile, readFile, unlink, rmdir } = require('node:fs/promises');
const { join } = require('node:path');
const sharp = require('sharp');
const { Button, Carousel } = require('@qadeer-xtech/rich');
const { runFFmpeg } = require('../ffmpeg');
const U = require('../utils');

async function portada(titulo, subtitulo, color) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
<rect width="640" height="360" fill="${color}"/>
<circle cx="488" cy="167" r="115" fill="none" stroke="#fdba74" stroke-width="2"/>
<circle cx="488" cy="167" r="85" fill="none" stroke="#fdba74" stroke-width="8" opacity=".55"/>
<path d="M458 129l73 38-73 38z" fill="#fdba74"/>
<text x="54" y="115" font-family="sans-serif" font-size="18" letter-spacing="5" fill="#fdba74">LABORATORIO</text>
<text x="50" y="196" font-family="sans-serif" font-size="68" font-weight="bold" fill="#fff">${titulo}</text>
<text x="54" y="240" font-family="sans-serif" font-size="23" fill="#e2e8f0">${subtitulo}</text>
</svg>`)).jpeg().toBuffer();
}

async function animar(imagen) {
  const dir = await mkdtemp(join(U.TMP_DIR, 'fichas-'));
  const entrada = join(dir, 'portada.jpg');
  const salida = join(dir, 'ficha.mp4');
  try {
    await writeFile(entrada, imagen);
    await runFFmpeg([
      '-hide_banner', '-loglevel', 'error', '-i', entrada, '-an',
      '-vf', "scale=1280:720,zoompan=z='1+on/500':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=72:s=640x360:fps=24",
      '-c:v', 'libx264', '-threads', '1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', salida,
    ]);
    return await readFile(salida);
  } finally {
    for (const archivo of [entrada, salida]) {
      try { await unlink(archivo); }
      catch (e) { if (e.code !== 'ENOENT') console.error('[TEST-FICHAS-LIMPIEZA]', e.message); }
    }
    await rmdir(dir);
  }
}

module.exports = async function fichas({ sock, groupJid, args, reply, sockPrincipal }) {
  if (args[0]?.toLowerCase() === 'info' && args.length === 1) {
    return reply({ text: '🧪 *Ficha de prueba*\nLa acción llegó al bot. No se modificó nada.' });
  }
  if (args.length) return reply({ text: U.aPrefijo('Uso: !test fichas') });

  try {
    const imagen = await portada('IMAGEN', 'Portada fija', '#312e81');
    const video = await animar(await portada('VIDEO', 'Tres segundos en movimiento', '#164e63'));
    const ficha = (media, cuerpo, codigo) => new Button(sock)
      .setMedia(media)
      .setBody(cuerpo)
      .setFooter('Laboratorio · Muestra visual')
      .addCopy('Copiar muestra', codigo);
    const foto = await ficha({ image: imagen }, '🖼️ *1 · Ficha de imagen*\nUna portada fija con un botón para copiar.', 'FICHA-IMAGEN').send(groupJid);
    const clip = await ficha({ video, seconds: 3 }, '🎬 *2 · Ficha de video*\nAbre el clip para ver la animación.', 'FICHA-VIDEO').send(groupJid);

    const tarjetas = [foto, clip].map((mensaje, i) => {
      const { header, footer, nativeFlowMessage } = mensaje.message.interactiveMessage;
      const buttons = [...nativeFlowMessage.buttons];
      if (sockPrincipal === undefined) buttons.push({
        name: 'quick_reply',
        buttonParamsJson: JSON.stringify({ display_text: 'Probar acción', id: U.aPrefijo('!test fichas info') }),
      });
      return { header, body: { text: `${i + 1} · ${i === 0 ? 'Portada fija' : 'Portada animada'}` }, footer, nativeFlowMessage: { ...nativeFlowMessage, buttons } };
    });
    await new Carousel(sock)
      .setBody('🎠 *3 · Carrusel*\nDesliza para comparar las dos portadas.')
      .setFooter('Laboratorio · Muestra visual')
      .addCard(tarjetas)
      .send(groupJid);
  } catch (e) {
    console.error('[TEST-FICHAS]', e.message);
    return reply({ text: '❌ No se completó el envío de las fichas de prueba.' });
  }
};
