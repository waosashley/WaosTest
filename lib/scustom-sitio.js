const { crearSitio } = require('./sitio');
const Editor = require('./scustom-editor');
const Perfiles = require('./scustom-perfiles');

// Editor público de stickers custom. Es un sitio aparte del panel: aquí no existe ninguna ruta de administración.
module.exports = crearSitio({
  etiqueta: 'SCUSTOM',
  subdominio: 'stickers',
  cookie: '__Host-scustom',
  pagina: 'scustom.html',
  maxSesiones: 40,
  duracionMs: 4 * 60 * 60 * 1000,
  vale: Perfiles.activo,
  atender: ctx => Editor.atender(ctx, { perfil: ctx.quien }),
  alCerrar: () => Editor.olvidar(false),
});
