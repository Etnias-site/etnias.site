// Uma entrada em curso enquanto a senha muda: vale a senha que a conta tem no fim. Dois aparelhos da mesma pessoa entram ao mesmo tempo.
// O servidor corre neste processo, para parar a entrada num ponto exato em vez de depender do acaso.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes, randomUUID, scryptSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from '../../preview/node_modules/bcryptjs/index.js'; // a mesma cópia que o servidor usa

const ANTES = 'Senha-antiga-2026', DEPOIS = 'Senha-nova-2026';
const scrypt = N => { const s = randomBytes(16); return { salt: s.toString('hex'), hash: scryptSync(ANTES, s, 32, { N, r: 8, p: 1, maxmem: 256 << 20 }).toString('hex'), ...(N === 65536 ? { n: N } : {}) }; };
const FORMATOS = { atual: () => ({ password: scrypt(65536) }), antigo: () => ({ password: scrypt(16384) }), importado: () => ({ legacyPassword: bcrypt.hashSync(ANTES, 4), legacyId: 1 }) };
const accounts = [], criar = (extra, username = `pessoa${accounts.length}`) => { accounts.push({ id: randomUUID(), username, name: username, googleKey: `${username}@exemplo.com`, phone: '', country: 'BR', createdAt: 1, sessions: [], ...extra }); return username; };
const PONTOS = { 'a meio da conferência': () => [bcrypt, 'compare'], 'entre a conferência e a gravação': () => [crypto.subtle, 'sign'] };
const MUDANCAS = { recuperacao: ['atual', 'antigo', 'importado'], recuperacaoAntiga: ['atual'], troca: ['atual'], provisoria: ['atual'] };
const casos = Object.keys(PONTOS).flatMap(ponto => Object.entries(MUDANCAS).flatMap(([mudanca, formatos]) => formatos.map(formato => ({ ponto, mudanca, formato, username: criar(FORMATOS[formato]()) }))));
const pares = Object.keys(PONTOS).flatMap(ponto => Object.keys(FORMATOS).map(formato => ({ ponto, formato, username: criar(FORMATOS[formato]()) })));
criar({ ...FORMATOS.atual(), role: 'admin' }, 'chefe');

const dir = await mkdtemp(join(tmpdir(), 'opy-entrada-')), recebidos = [];
await writeFile(join(dir, 'community.json'), JSON.stringify({ accounts }));
const ouvir = async fn => { const s = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { q.body = b ? JSON.parse(b) : undefined; fn(q, r); }); }); await new Promise(f => s.listen(0, '127.0.0.1', f)); return s; };
const entrega = await ouvir((q, r) => { if (q.method === 'POST') recebidos.push(q.body); r.end('{}'); }); // só as entregas: há programas que sondam as portas locais
Object.assign(process.env, { OPY_LOCAL_DATA_DIR: dir, OPY_STORAGE_ENGINE: 'sqlite', OPY_SESSION_SECRET: 'teste-entrada-segredo-longo-2026-xxxxxxxxxxx', OPY_CODE_WEBHOOK_URL: `http://127.0.0.1:${entrega.address().port}/` });
const { default: handler } = await import('../../preview/server/community.mjs'), { readState } = await import('../../preview/server/store.mjs');
const site = await ouvir(handler), base = `http://127.0.0.1:${site.address().port}`;
after(async () => { for (const s of [site, entrega]) { s.closeAllConnections(); s.close(); } await rm(dir, { recursive: true, force: true }).catch(() => {}); }); // no Windows o banco ainda aberto segura a pasta

let n = 0;
const api = async (body, cookie = '') => { const r = await fetch(`${base}/api/community`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'x-forwarded-for': `10.9.${n >> 8}.${n++ & 255}`, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
const entrar = (username, password) => api({ action: 'login', username, password });
const viva = async cookie => (await fetch(`${base}/api/community?view=account`, { headers: { cookie } })).status === 200;
const conta = async username => (await readState()).data.accounts.find(a => a.username === username);
const codigo = async (body, para) => { await api(body); for (let i = 0; i < 400; i++) { const r = recebidos.find(x => x.to === para); if (r) return r.code; await new Promise(f => setTimeout(f, 10)); } assert.fail(`o código para ${para} não chegou`); };
const mudar = {
  async recuperacao(u) { const alvo = { channel: 'email', target: `${u}@exemplo.com` }; return api({ action: 'recovery_confirm', ...alvo, newPassword: DEPOIS, code: await codigo({ action: 'recovery_request', ...alvo }, alvo.target) }); },
  async recuperacaoAntiga(u) { return api({ action: 'recover_confirm', identity: u, newPassword: DEPOIS, code: await codigo({ action: 'recover_request', identity: u }, `${u}@exemplo.com`) }); },
  async troca(u, sessao) { return api({ action: 'password_change', current: ANTES, next: DEPOIS }, sessao); },
  async provisoria(u, sessao, chefe) { return api({ action: 'admin_reset_password', userKey: `id:${(await conta(u)).id}`, reason: 'pediu à equipe' }, chefe); }
};
// Pára a próxima chamada de objeto[metodo]. As chamadas seguintes passam.
function parar(t, [objeto, metodo]) {
  const original = objeto[metodo]; let avisar, soltar, primeira = true;
  const chegou = new Promise(r => avisar = r), porta = new Promise(r => soltar = r);
  const m = t.mock.method(objeto, metodo, async function (...args) { if (primeira) { primeira = false; avisar(); await porta; } return original.apply(this, args); });
  // Se a entrada responder sem passar pelo ponto, o teste falha logo em vez de esperar.
  return { chega: entrada => Promise.race([chegou, entrada.then(r => assert.fail(`a entrada respondeu ${r.status} antes do ponto`))]), soltar, repor: () => m.mock.restore() };
}

for (const { ponto, mudanca, formato, username } of casos) {
  test(`${mudanca}, senha em formato ${formato}, ${ponto}: a entrada com a senha antiga é recusada`, { timeout: 20e3 }, async t => {
    await conta(username).then(a => { if (mudanca === 'recuperacaoAntiga') a.emailVerifiedAt = 1; }); // a API antiga só atende contatos confirmados
    const chefe = mudanca === 'provisoria' ? (await entrar('chefe', ANTES)).cookie : '', aberta = mudanca === 'troca' ? (await entrar(username, ANTES)).cookie : '';
    const p = parar(t, PONTOS[ponto]()), entrada = entrar(username, ANTES);
    await p.chega(entrada);
    const m = await mudar[mudanca](username, aberta, chefe); assert.equal(m.status, 200, JSON.stringify(m.data).slice(0, 200));
    p.soltar(); const r = await entrada; p.repor();
    assert.equal(r.status, 401); assert.equal(r.data.error, 'Usuário ou senha não conferem.'); assert.equal(r.cookie, '');
    const a = await conta(username);
    assert.equal(a.sessions.length, mudanca === 'troca' ? 1 : 0, 'nenhuma sessão nova'); assert.equal(a.legacyPassword, undefined);
    assert.equal((await entrar(username, ANTES)).status, 401, 'a senha antiga não volta a valer');
    assert.equal((await entrar(username, mudanca === 'provisoria' ? m.data.temporaryPassword : DEPOIS)).status, 200, 'a nova vale');
  });
}

for (const { ponto, formato, username } of pares) {
  test(`dois aparelhos ao mesmo tempo, senha em formato ${formato}, ${ponto}: entram os dois`, { timeout: 20e3 }, async t => {
    const p = parar(t, PONTOS[ponto]()), primeiro = entrar(username, ANTES);
    await p.chega(primeiro);
    const segundo = await entrar(username, ANTES), guardada = (await conta(username)).password; assert.equal(segundo.status, 200);
    p.soltar(); const r = await primeiro; p.repor();
    assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200)); assert.ok(await viva(r.cookie) && await viva(segundo.cookie));
    const a = await conta(username);
    assert.deepEqual(a.password, guardada, 'a senha convertida não é gravada outra vez'); assert.equal(a.password.n, 65536); assert.equal(a.legacyPassword, undefined);
    assert.equal((await entrar(username, ANTES)).status, 200);
  });
}
