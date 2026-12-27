// UTAC 061: o guardião de segredos corre contra um repositório git real e temporário.
// Os segredos de exemplo são todos falsos e montados aos bocados: escritos por extenso, este ficheiro reprovava no próprio guardião.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/guardiao-ci.mjs', import.meta.url));
const amb = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete amb.GITHUB_OUTPUT;
const F = 'falso', par = (k, v) => `{ "${k}": "${v}" }\n`;
const google = 'AIza' + 'Sy' + 'D' + 'x1_-'.repeat(8), SHA256 = 'a1b2c3d4'.repeat(8), SHA1 = 'a1b2c3d4'.repeat(5), MD5 = 'a1b2c3d4'.repeat(4), UUID = '123e4567-e89b-42d3-a456-426614174000';
const casos = [
  ['sql_db_pass, com símbolos no valor', { 'c.json': par('sql_db_pass', `${F}#{1}&,;:=+`) }, 1],
  ['password', { 'c.json': par('password', `${F}-12345`) }, 1],
  ['secret', { 'c.json': par('secret', `${F}-12345`) }, 1],
  ['api_key', { 'c.json': par('api_key', `${F}-12345`) }, 1],
  ['token', { 'c.json': par('token', `${F}_-`.repeat(4)) }, 1],
  ['chave Google numa atribuição', { 'c.js': `const fake_secret="${google}";\n` }, 1],
  ['chave Google dentro de um URL em PHP', { 'c.php': `<?php $u = 'https://x/?key=${google}&part=a';\r\n` }, 1],
  ['sk_live', { 'c.js': `'${'sk_' + 'live_' + 'a1'.repeat(12)}'\n` }, 1],
  ['pk_live', { 'c.js': `'${'pk_' + 'live_' + 'a1'.repeat(12)}'\n` }, 1],
  ['segredo numa linha acrescentada a um ficheiro que já existia', { 'velho.json': `{}\n\n${par('password', `${F}-12345`)}` }, 1],
  ['ficheiro escondido por .gitattributes', { '.gitattributes': '*.json -diff\n', 'c.json': par('password', `${F}-12345`) }, 1],
  ['nome com espaço e acento', { 'configuração nova.json': par('password', `${F}-12345`) }, 1],
  ['linha que imita um cabeçalho de diff não esconde a seguinte', { 'c.txt': `++ b/x\n@@ -0,0 +1 @@\n${par('password', `${F}-12345`)}` }, 1],
  ['hash SHA-256', { 'c.json': par('sha256', SHA256) + SHA256 + '\n' }, 0],
  ['hashes SHA-1 e MD5', { 'c.json': par('commit', SHA1) + par('md5', MD5) }, 0],
  ['UUID', { 'c.json': par('id', UUID) }, 0],
  ['token que é um UUID ou um hash', { 'c.json': par('token', UUID) + par('token', SHA256) + par('token', MD5) }, 0],
  ['lockfile e node_modules', { 'package-lock.json': par('password', `${F}-12345`), 'preview/package-lock.json': par('password', `${F}-12345`), 'preview/node_modules/a/b.json': par('password', `${F}-12345`) }, 0],
  ['valor lido do ambiente', { 'c.php': "<?php $k = getenv('GOOGLE_API_KEY');\n", 'c.js': 'const password = process.env.SENHA;\n' }, 0],
  ['valor curto ou vazio', { 'c.json': par('password', '') + par('password', '1234567') }, 0],
  ['tirar um segredo passa', { 'sujo.json': '{}\n' }, 0]
];
function repo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'secrets-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const g = (...a) => { const r = spawnSync('git', a, { cwd: dir, env: amb, encoding: 'utf8' }); assert.equal(r.status, 0, `${a}: ${r.stderr}`); return r.stdout.trim(); };
  const commit = ficheiros => {
    for (const [f, c] of Object.entries(ficheiros)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
    g('add', '-A', '-f', '.'); g('commit', '-q', '-m', 'm'); return g('rev-parse', 'HEAD');
  };
  g('init', '-q', '-b', 'main');
  const base = commit({ 'velho.json': '{}\n', 'sujo.json': par('password', `${F}-antigo`) });
  const corre = (modo, ...a) => { const r = spawnSync(process.execPath, [script, modo, 'secrets', ...a], { cwd: dir, env: amb, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  return { g, commit, base, corre };
}
test('verificar secrets', async t => {
  const r = repo(t);
  for (const [nome, ficheiros, esperado] of casos) await t.test(`${nome} → ${esperado ? 'reprova' : 'passa'}`, () => {
    r.g('checkout', '-q', '-f', '--detach', r.base);
    const s = r.corre('verificar', r.base, r.commit(ficheiros));
    assert.equal(s.status, esperado, s.out);
  });
});
test('a mensagem diz o ficheiro e a linha certos e nunca o valor', t => {
  const r = repo(t), s = r.corre('verificar', r.base, r.commit({ 'velho.json': `{}\n\n\n${par('password', `${F}-12345`)}`, 'a b.js': `\n'${google}'\n` }));
  assert.equal(s.status, 1);
  assert.match(s.out, /"velho\.json", linha 4: password/);
  assert.match(s.out, /"a b\.js", linha 2: chave Google/);
  assert.ok(!s.out.includes(F) && !s.out.includes(google), 'o valor não pode ir para um log público');
});
test('a main avançar não reprova um ramo antigo', t => {
  const r = repo(t), ramo = r.commit({ 'x.txt': 'x\n' });
  r.g('checkout', '-q', '-f', '--detach', r.base);
  const main = r.commit({ 'sujo.json': '{}\n' });
  assert.equal(r.corre('verificar', main, ramo).status, 0);
});
test('nunca reverte, e um erro sai com 2', t => {
  const r = repo(t), mau = r.commit({ 'c.json': par('password', `${F}-12345`) });
  const s = r.corre('reverter', r.base, mau, 'main');
  assert.equal(s.status, 2);
  assert.match(s.out, /secrets nunca reverte/);
  assert.equal(r.corre('verificar', r.base, 'f'.repeat(40)).status, 2);
});
test('workflow: corre em todos os PRs com a versão da main e comenta só com violação', () => {
  const y = readFileSync(new URL('../../.github/workflows/guardiao-secrets.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(y, /on:\n {2}pull_request:\n {4}branches: \[main\]\n\n/);
  assert.match(y, /git show "\$ANTES:scripts\/guardiao-ci\.mjs" > "\$g"\n/);
  assert.match(y, /node "\$g" verificar secrets /);
  assert.match(y, /if: failure\(\) && steps\.verificar\.outputs\.violacao == 'sim'/);
  assert.ok(!/pull_request_target|contents: write/.test(y));
});
