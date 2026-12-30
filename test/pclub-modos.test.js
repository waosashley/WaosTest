require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('los grupos empiezan en unificado, aunque alguien tuviera su modo de antes', () => {
  fs.writeFileSync(path.join(process.env.BOT_DATA_DIR, 'pclub.json'), JSON.stringify({ ids: [], grupos: {
    'a@g.us': { turnos: [], modos: { 200: 'grupo' } },
    'b@g.us': { turnos: [], modo: 'grupo' },
  } }));
  const PClub = require('../lib/pclub');
  assert.equal(PClub.modoDe('a@g.us'), 'unificado');
  assert.equal(PClub.modoDe('b@g.us'), 'grupo', 'lo elegido para el grupo se respeta');
  assert.equal(PClub.modoDe('nuevo@g.us'), 'unificado');
  PClub.cambiarModo('a@g.us', 'solo');
  assert.equal(PClub.modoDe('a@g.us'), 'solo');
});
