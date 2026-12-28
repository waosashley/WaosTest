require('./datos-aislados');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chequeoSintaxis, testEnSegundoPlano } = require('../plugins/update');

const carpeta = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'update-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('!update revisa la sintaxis de lo cambiado y no tropieza con los archivos borrados', async t => {
  const dir = carpeta(t);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  const guardar = () => { git('add', '-A'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
  git('init', '-q');
  fs.mkdirSync(path.join(dir, 'plugins'));
  fs.writeFileSync(path.join(dir, 'plugins/viejo.js'), '1;');
  const a = guardar();
  fs.rmSync(path.join(dir, 'plugins/viejo.js'));
  fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'plugins/nuevo.js'), '2;');
  const b = guardar();
  assert.equal(await chequeoSintaxis(a, b, dir), 1);
  fs.writeFileSync(path.join(dir, 'plugins/nuevo.js'), 'const = ;');
  await assert.rejects(chequeoSintaxis(b, guardar(), dir), /nuevo\.js/);
});

test('los tests de !update dejan su resultado en el log y se cortan si se cuelgan', async t => {
  const correr = async (guion, limite) => {
    const dir = carpeta(t), log = path.join(dir, 'pm2.log');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node guion.js' } }));
    fs.writeFileSync(path.join(dir, 'guion.js'), guion);
    testEnSegundoPlano({ cwd: dir, limite, log });
    for (let i = 0; i < 300; i++) {
      if (fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('\n')) break;
      await new Promise(r => setTimeout(r, 100));
    }
    await new Promise(r => setTimeout(r, 200));
    return { dir, log: fs.readFileSync(log, 'utf8') };
  };
  const previo = process.env.TMPDIR;
  process.env.TMPDIR = os.tmpdir();
  t.after(() => { if (previo === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previo; });

  const [bien, mal, colgado] = await Promise.all([
    correr('process.exit(process.env.TMPDIR ? 1 : 0)', 60),
    correr('console.log("not ok 1 - roto"); process.exit(1)', 60),
    correr('require("fs").writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000)', 5),
  ]);
  assert.match(bien.log, /pasaron todos/);
  assert.match(mal.log, /fallaron \(código 1\)[^]*not ok 1 - roto/);
  assert.match(colgado.log, /superaron el límite de 5 s/);
  const pid = Number(fs.readFileSync(path.join(colgado.dir, 'pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'no queda el proceso colgado');
});
