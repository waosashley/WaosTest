const U = require('./utils');
const ImageBans = require('./imagebans');
const { crearAlmacen } = require('./stickerhash');

// Huellas visuales de imágenes baneadas (!banimagen). Archivo y carpeta separados de los stickers.
module.exports = crearAlmacen({
  archivo: 'imageVisual.json', carpeta: U.IMAGES_DIR, ext: '.jpg',
  todosBaneados: () => ImageBans.todosLosBaneados(),
});
