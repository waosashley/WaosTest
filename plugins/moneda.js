module.exports = {
  name: 'moneda',
  public: true,
  run: async ({ reply }) => {
    return reply({ text: `🪙 Salió *${Math.random() < 0.5 ? 'cara' : 'cruz'}*` });
  },
};
