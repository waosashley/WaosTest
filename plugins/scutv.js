const { cortar } = require('./cutv');

module.exports = {
  name: 'scutv',
  public: true,
  run: ctx => cortar(ctx, true),
};
