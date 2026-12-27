// Códigos por e-mail e WhatsApp, do pedido HTTP ao provedor: recuperação de senha (recovery_*) e confirmação de contato.
// O provedor é um servidor local; o motor é o SQLite, como em produção.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from './helpers-server.mjs';
import { accountAction } from '../../preview/server/account.mjs';
import { issueRecoveryCode, verifyAndConsumeRecoveryCode } from '../../preview/server/recovery.mjs';

const SENHA = 'Senha-de-teste-2026', NOVA = 'Outra-senha-2026', FANTASMA = 'fantasma@exemplo.com';
const dorme = ms => new Promise(r => setTimeout(r, ms));
const ate = async (fn, ms = 6000) => { for (const fim = Date.now() + ms; Date.now() < fim;) { const v = fn(); if (v) return v; await dorme(25); } return null; };
const errado = codigo => String((Number(codigo) + 1) % 1e6).padStart(6, '0');
let pedidos = 0;
const ip = () => `10.20.${pedidos >> 8}.${pedidos++ & 255}`; // cada pedido chega de um endereço diferente

async function provedor() {
  const p = { recebidos: [], estado: 200, trava: Promise.resolve() };
  const srv = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => raw += d);
    req.on('end', async () => { p.recebidos.push(JSON.parse(raw)); await p.trava; res.statusCode = p.estado; res.end('{}'); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  p.url = `http://127.0.0.1:${srv.address().port}/`;
  p.para = to => p.recebidos.filter(x => x.to === to);
  p.fechar = () => { srv.closeAllConnections(); srv.close(); };
  return p;
}
async function montar(t, seed) {
  const p = await provedor(); t.after(() => p.fechar());
  const s = await startServer({ seed, env: { OPY_CODE_WEBHOOK_URL: p.url, OPY_STORAGE_ENGINE: 'sqlite' } }); t.after(() => s.stop());
  const chama = async (body, opcoes = {}) => { const { status, data } = await s.api(body, { ip: ip(), ...opcoes }); return { status, data }; };
  return {
    s, p,
    criar: (username, contact) => s.api({ action: 'register', acceptTerms: true, username, name: username, password: SENHA, contact }, { ip: ip() }),
    pedir: target => chama({ action: 'recovery_request', channel: 'email', target }),
    confirmar: (target, code) => chama({ action: 'recovery_confirm', channel: 'email', target, code, newPassword: NOVA }),
    entrar: async (username, password) => (await chama({ action: 'login', username, password })).status,
    codigo: async (to, n = 1) => (await ate(() => p.para(to)[n - 1]))?.code,
    estado: async () => JSON.parse(await s.file())
  };
}

test('recuperação: com 4 erros o código certo ainda vale, uma só vez, e encerra as sessões', async t => {
  const { s, criar, pedir, confirmar, entrar, codigo } = await montar(t);
  const { cookie } = await criar('ana', 'ana@exemplo.com');
  assert.equal((await pedir('ana@exemplo.com')).status, 200);
  const c = await codigo('ana@exemplo.com'); assert.match(c, /^\d{6}$/);
  for (let i = 0; i < 4; i++) assert.equal((await confirmar('ana@exemplo.com', errado(c))).status, 400);
  assert.equal((await confirmar('ana@exemplo.com', c)).status, 200);
  assert.equal(await entrar('ana', NOVA), 200); assert.equal(await entrar('ana', SENHA), 401);
  assert.equal((await s.get('/api/community', { cookie })).status, 401, 'as sessões anteriores acabam');
  assert.equal((await confirmar('ana@exemplo.com', c)).status, 400, 'o código só serve uma vez');
});

test('recuperação: 5 erros travam o código, seja qual for o endereço e mesmo depois de reiniciar; um código novo funciona', async t => {
  const a = await montar(t);
  await a.criar('ana', 'ana@exemplo.com'); await a.pedir('ana@exemplo.com');
  const c = await a.codigo('ana@exemplo.com');
  for (let i = 0; i < 5; i++) assert.equal((await a.confirmar('ana@exemplo.com', errado(c))).status, 400);
  assert.equal((await a.confirmar('ana@exemplo.com', c)).status, 400, 'travado');
  await a.pedir('ana@exemplo.com'); await dorme(400);
  assert.equal(a.p.para('ana@exemplo.com').length, 1, 'travar não encurta a espera de 1 minuto');

  // O que ficou no disco sobe noutro servidor, já passado o minuto de espera.
  const estado = await a.estado();
  for (const e of Object.values(estado.recoveryCodes)) e.createdAt -= 61_000;
  const b = await montar(t, estado);
  assert.equal((await b.confirmar('ana@exemplo.com', c)).status, 400, 'continua travado depois de reiniciar');
  assert.equal(await b.entrar('ana', SENHA), 200, 'a senha não mudou');
  await b.pedir('ana@exemplo.com');
  const novo = await b.codigo('ana@exemplo.com');
  assert.equal((await b.confirmar('ana@exemplo.com', novo)).status, 200);
  assert.equal(await b.entrar('ana', NOVA), 200);
});

test('recuperação: erros enviados ao mesmo tempo contam todos', async t => {
  const { criar, pedir, confirmar, entrar, codigo } = await montar(t);
  await criar('ana', 'ana@exemplo.com'); await pedir('ana@exemplo.com');
  const c = await codigo('ana@exemplo.com');
  const r = await Promise.all(Array.from({ length: 8 }, () => confirmar('ana@exemplo.com', errado(c))));
  assert.deepEqual(r.map(x => x.status), Array(8).fill(400));
  assert.equal((await confirmar('ana@exemplo.com', c)).status, 400);
  assert.equal(await entrar('ana', SENHA), 200);
});

test('recuperação: a resposta ao pedido é a mesma em todos os casos e não espera pelo provedor', async t => {
  const { s, p, criar, pedir, codigo } = await montar(t);
  await criar('ana', 'ana@exemplo.com'); await criar('bia', 'bia@exemplo.com');
  const modelo = await pedir(FANTASMA);
  assert.equal(modelo.status, 200); assert.match(modelo.data.message, /menos de 1 minuto/);

  let soltar; p.trava = new Promise(r => { soltar = r; }); // o provedor só responde quando o teste deixar
  const semEsperar = pedido => Promise.race([pedido, dorme(5000).then(() => 'ficou à espera do provedor')]);
  assert.deepEqual(await semEsperar(pedir('ana@exemplo.com')), modelo, 'com conta');
  assert.ok(await codigo('ana@exemplo.com'), 'o código seguiu');
  assert.deepEqual(await semEsperar(pedir('ana@exemplo.com')), modelo, 'segundo pedido no mesmo minuto');
  soltar(); await dorme(200);
  assert.equal(p.para('ana@exemplo.com').length, 1, 'no mesmo minuto não sai outro código');

  p.estado = 500;
  assert.deepEqual(await pedir('bia@exemplo.com'), modelo, 'provedor em falha');
  // «ERRO 5» é o que o monitor do servidor conta (deploy/opy/monitor/opy-monitor.sh).
  assert.ok(await ate(() => /ERRO 502 recuperação/.test(s.logs())), 'a falha de envio fica no log');
  assert.doesNotMatch(s.logs(), /bia@exemplo|ana@exemplo/, 'sem o contato da pessoa');
  assert.equal((s.logs().match(/ERRO \d/g) || []).length, 1, 'esperar 1 minuto não é erro');
  assert.equal(p.para(FANTASMA).length, 0);
});

test('recuperação: toda recusa de código tem a mesma resposta', async t => {
  const { criar, pedir, confirmar, codigo } = await montar(t);
  for (const u of ['ana', 'bia', 'caue']) await criar(u, `${u}@exemplo.com`);
  const modelo = await confirmar(FANTASMA, '123456'); assert.equal(modelo.status, 400);
  assert.deepEqual(await confirmar('caue@exemplo.com', '123456'), modelo, 'conta sem pedido');
  await pedir('ana@exemplo.com'); const c = await codigo('ana@exemplo.com');
  for (let i = 1; i <= 6; i++) assert.deepEqual(await confirmar('ana@exemplo.com', errado(c)), modelo, `erro ${i}`);
  assert.deepEqual(await confirmar('ana@exemplo.com', c), modelo, 'travado');
  await pedir('bia@exemplo.com'); const d = await codigo('bia@exemplo.com');
  assert.equal((await confirmar('bia@exemplo.com', d)).status, 200);
  assert.deepEqual(await confirmar('bia@exemplo.com', d), modelo, 'já usado');
});

test('recuperação: o código vence em 10 minutos', () => {
  const env = { OPY_CODE_WEBHOOK_URL: 'http://127.0.0.1:9/' }, now = Date.now(), alvo = { channel: 'email', target: 'ana@exemplo.com' };
  const novo = () => { const state = { accounts: [{ id: 'a1', googleKey: 'ana@exemplo.com' }] }; return { state, code: issueRecoveryCode(state, { ...alvo, env, now }).deliver.code }; };
  const antes = novo(); assert.equal(verifyAndConsumeRecoveryCode(antes.state, { ...alvo, code: antes.code, now: now + 599_000 }).id, 'a1');
  const depois = novo(); assert.throws(() => verifyAndConsumeRecoveryCode(depois.state, { ...alvo, code: depois.code, now: now + 600_000 }), { status: 400 });
});

test('recuperação: no máximo 8 pedidos por hora por contato, exista a conta ou não', async t => {
  const { criar, pedir } = await montar(t);
  await criar('ana', 'ana@exemplo.com');
  const nove = async formas => { const r = []; for (let i = 0; i < 9; i++) r.push(await pedir(formas[i % formas.length])); return r; };
  const com = await nove(['ana@exemplo.com', ' Ana@Exemplo.com ']), sem = await nove([FANTASMA, 'FANTASMA@exemplo.com']);
  assert.deepEqual(com.map(r => r.status), [...Array(8).fill(200), 429]);
  assert.deepEqual(com, sem);
  assert.equal((await pedir('outra@exemplo.com')).status, 200, 'os outros contatos não são afetados');
  assert.equal((await pedir('sem-arroba')).status, 400);
});

test('confirmação de contato: 5 erros travam o código; com 4, o certo ainda vale', async t => {
  const { s, criar, codigo, estado } = await montar(t);
  const confirmado = async u => (await estado()).accounts.find(a => a.username === u).contactVerified === true;
  for (const [u, erros, status] of [['ana', 5, 400], ['bia', 4, 200]]) {
    const { cookie } = await criar(u, `${u}@exemplo.com`);
    const conta = body => s.api(body, { cookie, ip: ip() });
    assert.equal((await conta({ action: 'contact_verify_request' })).status, 200);
    const c = await codigo(`${u}@exemplo.com`);
    for (let i = 0; i < erros; i++) assert.equal((await conta({ action: 'contact_verify_confirm', code: errado(c) })).status, 400);
    assert.equal((await conta({ action: 'contact_verify_confirm', code: c })).status, status, `${erros} erros`);
    assert.equal(await confirmado(u), status === 200);
  }
});

test('confirmação de contato: no máximo 8 pedidos por hora por conta', t => {
  const antes = { url: process.env.OPY_CODE_WEBHOOK_URL, segredo: process.env.OPY_SESSION_SECRET };
  t.after(() => { for (const [k, v] of [['OPY_CODE_WEBHOOK_URL', antes.url], ['OPY_SESSION_SECRET', antes.segredo]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  process.env.OPY_CODE_WEBHOOK_URL = 'http://127.0.0.1:9/'; process.env.OPY_SESSION_SECRET = 'segredo-de-teste';
  const conta = id => ({ id, googleKey: `${id}@exemplo.com` }), a = conta('conta-a'), t0 = Date.now();
  const pedir = (account, minuto) => accountAction({ accounts: [account] }, account, { action: 'contact_verify_request' }, 's', t0 + minuto * 60_000);
  for (let m = 0; m < 8; m++) assert.match(pedir(a, m).deliver.code, /^\d{6}$/);
  assert.throws(() => pedir(a, 8), { status: 429 });
  assert.ok(pedir(conta('conta-b'), 8).deliver, 'as outras contas não são afetadas');
  assert.ok(pedir(a, 61).deliver, 'passada a hora, volta a poder pedir');
});

test('recuperação: todos os pedidos gravam, na tela e na API antiga', async t => {
  const { s, criar, pedir, confirmar, codigo } = await montar(t);
  // O fluxo antigo só envia para contato confirmado.
  const { cookie } = await criar('ana', 'ana@exemplo.com');
  await s.api({ action: 'contact_verify_request' }, { cookie, ip: ip() });
  assert.equal((await s.api({ action: 'contact_verify_confirm', code: await codigo('ana@exemplo.com') }, { cookie, ip: ip() })).status, 200);
  const antigo = (action, identity, mais) => s.api({ action, identity, ...mais }, { ip: ip() });
  const tentar = (identity, code) => antigo('recover_confirm', identity, { code, newPassword: NOVA });
  const cache = async () => (await fetch(s.base + '/api/community?view=auth_branding')).headers.get('x-opy-cache');
  const depoisDe = async pedido => { await cache(); assert.equal(await cache(), 'HIT'); await pedido(); await dorme(150); return cache(); };
  await pedir('aquecimento@exemplo.com'); await dorme(150);
  const pares = [
    ['pedido', () => pedir(FANTASMA), () => pedir('ana@exemplo.com')],
    ['segundo pedido no mesmo minuto', () => pedir(FANTASMA), () => pedir('ana@exemplo.com')],
    ['código errado', () => confirmar(FANTASMA, '000000'), async () => confirmar('ana@exemplo.com', errado(await codigo('ana@exemplo.com', 2)))],
    ['API antiga: pedido', () => antigo('recover_request', FANTASMA), () => antigo('recover_request', 'ana@exemplo.com')],
    ['API antiga: segundo pedido no mesmo minuto', () => antigo('recover_request', FANTASMA), () => antigo('recover_request', 'ana@exemplo.com')],
    ['API antiga: código errado', () => tentar(FANTASMA, '000000'), async () => tentar('ana@exemplo.com', errado(await codigo('ana@exemplo.com', 3)))]
  ];
  for (const [nome, sem, com] of pares) assert.equal(await depoisDe(com), await depoisDe(sem), nome);
});
