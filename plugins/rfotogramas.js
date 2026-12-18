const { ejecutar } = require('./fotogramas');

const USO = 'Uso: responde a un vídeo con:\n' +
  '*!rfotogramas* → fotogramas clave de todo el vídeo\n' +
  '*!rfotogramas 00:03 00:14* → solo del segundo 3 al 14\n' +
  '*!rfotogramas 00:03* → desde el segundo 3 hasta el final\n' +
  'Descarta los fotogramas casi idénticos al anterior (partes quietas) y deja los que tienen movimiento, para rotoscopia.';

module.exports = {
  name: 'rfotogramas',
  public: true,
  run: ctx => ejecutar(ctx, {
    uso: USO,
    filtro: 'mpdecimate',
    descripcion: 'fotogramas clave, sin repetidos casi idénticos',
    nombreZip: 'video_rfotogramas.zip',
  }),
};
