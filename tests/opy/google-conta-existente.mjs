// Entrar com Google quando já existe uma conta com o mesmo e-mail. O Google é simulado por fetchImpl: nada sai da máquina.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { startServer } from './helpers-server.mjs';
import { hashPassword } from '../../preview/server/session.mjs';
import { startGoogleAuth, handleGoogleCallback } from '../../preview/server/google-auth.mjs';

const EMAIL = 'ana@exemplo.com', SUB = 'google-ana', secret = 'segredo-de-teste-com-mais-de-32-caracteres';
const env = { OPY_GOOGLE_CLIENT_ID: 'cliente', OPY_GOOGLE_CLIENT_SECRET: 'segredo' };
const resposta = () => ({ h: {}, statusCode: 200, setHeader(k, v) { this.h[k.toLowerCase()] = v; }, getHeader(k) { return this.h[k.toLowerCase()]; }, end() {} });

async function entrar(conta, eu = SUB) {
  const state = { accounts: conta ? [{ id: 'conta-1', username: 'ana', password: 'hash', googleKey: EMAIL, ...conta }] : [] };
  const antes = structuredClone(state.accounts), headers = { host: 'etnias.teste' };
  const fetchImpl = async url => Response.json(url.includes('/token') ? { access_token: 'x' } : { sub: eu, email: EMAIL, email_verified: true, name: 'Ana' });
  const ida = resposta(); startGoogleAuth({ url: '/api/auth/google/start?next=/', headers }, ida, { secret, env });
  const cookie = [].concat(ida.h['set-cookie'])[0].split(';')[0], sinal = new URL(ida.h.location).searchParams.get('state');
  const volta = resposta();
  await handleGoogleCallback({ url: `/api/auth/google/callback?code=c&state=${sinal}`, headers: { ...headers, cookie } }, volta, {
    secret, env, fetchImpl, transact: async fn => fn(state), createSession: async id => ({ token: id, session: { id: 's-google' } }),
    cookieHeader: token => `sessao=${token}`, createTwoFactorChallenge: () => 'desafio', stampSession() {}, reactivateOnLogin() {},
    addSession: (a, s) => (a.sessions ||= []).push(s), isSuspended: a => !!a.suspensa
  });
  return { para: volta.h.location, sessao: [].concat(volta.h['set-cookie']).find(c => c.startsWith('sessao='))?.slice(7), contas: state.accounts, antes };
}

test('Google: liga-se à conta que já tem este e-mail confirmado', async () => {
  const casos = { 'confirmado pelo Google ou por recuperação': { emailVerifiedAt: 1 }, 'confirmado por código': { contactVerified: true }, 'importada e confirmada': { legacyId: 0, emailVerifiedAt: 1 }, 'já ligada': { googleSub: SUB } };
  for (const [nome, conta] of Object.entries(casos)) {
    const r = await entrar(conta);
    assert.equal(r.para, '/', nome); assert.equal(r.sessao, 'conta-1', nome); assert.equal(r.contas[0].googleSub, SUB, nome); assert.equal(r.contas.length, 1, nome);
  }
});

test('Google: com o e-mail da conta por confirmar, pede a confirmação e não altera nada', async () => {
  const casos = { 'sem confirmação': {}, 'importada, nunca confirmada aqui': { legacyId: 0 }, 'só o telefone confirmado': { phone: '+5511912345678', phoneVerifiedAt: 1 }, 'recuperada por WhatsApp': { phone: '+5511912345678', phoneVerifiedAt: 1, contactVerified: true }, 'com duas etapas': { totp: { enabledAt: 1 } } };
  for (const [nome, conta] of Object.entries(casos)) {
    const r = await entrar(conta);
    assert.equal(r.para, '/entrar/?auth_error=google_confirme_email', nome); assert.equal(r.sessao, undefined, nome); assert.deepEqual(r.contas, r.antes, nome);
  }
  assert.match(await readFile(new URL('../../preview/preview.js', import.meta.url), 'utf8'), /google_confirme_email:'[^']{40,}'/, 'a tela explica o que fazer');
});

test('Google: quem já está ligado entra, e só o e-mail que o Google confirmou fica confirmado', async () => {
  const mudou = await entrar({ googleKey: 'outro@exemplo.com', googleSub: SUB });
  assert.equal(mudou.para, '/'); assert.equal(mudou.contas[0].googleKey, 'outro@exemplo.com'); assert.equal(mudou.contas[0].emailVerifiedAt, undefined);
  const mesmo = await entrar({ googleSub: SUB }); assert.ok(mesmo.contas[0].emailVerifiedAt);
  const semEmail = await entrar({ googleKey: '', googleSub: SUB }); assert.equal(semEmail.contas[0].googleKey, EMAIL); assert.ok(semEmail.contas[0].emailVerifiedAt);
});

test('Google: sem conta com este e-mail cria uma nova; conta suspensa continua suspensa', async () => {
  const nova = await entrar(null);
  assert.equal(nova.para, '/'); assert.equal(nova.contas.length, 1); assert.equal(nova.contas[0].googleKey, EMAIL); assert.ok(nova.contas[0].emailVerifiedAt); assert.equal(nova.sessao, nova.contas[0].id);
  assert.equal((await entrar({ suspensa: true })).para, '/entrar/?auth_error=conta_suspensa');
});

test('Google: a primeira confirmação do e-mail por recuperação retira a ligação anterior', async t => {
  const recebidos = [], hook = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { recebidos.push(JSON.parse(b)); r.end('{}'); }); });
  await new Promise(r => hook.listen(0, '127.0.0.1', r)); t.after(() => { hook.closeAllConnections(); hook.close(); });
  const senha = hashPassword('Senha-antiga-2026'), conta = (n, extra) => ({ id: randomUUID(), username: n, name: n, password: senha, googleKey: `${n}@exemplo.com`, googleSub: `google-de-${n}`, createdAt: 1, ...extra });
  const seed = { accounts: [conta('ana'), conta('bia', { emailVerifiedAt: 1 }), conta('caio', { phone: '+5511912345678', phoneVerifiedAt: 1 }), conta('davi', { contactVerified: true })] };
  const s = await startServer({ seed, env: { OPY_CODE_WEBHOOK_URL: `http://127.0.0.1:${hook.address().port}/`, OPY_STORAGE_ENGINE: 'sqlite' } }); t.after(() => s.stop());
  const recuperar = async (n, pedir, confirmar) => {
    assert.equal((await s.api(pedir)).status, 200);
    for (let i = 0; i < 200 && !recebidos.some(x => x.to === `${n}@exemplo.com`); i++) await new Promise(r => setTimeout(r, 25));
    const { code } = recebidos.find(x => x.to === `${n}@exemplo.com`);
    assert.equal((await s.api({ ...confirmar, code, newPassword: 'Senha-nova-2026' })).status, 200, n);
  };
  for (const n of ['ana', 'bia']) { const alvo = { channel: 'email', target: `${n}@exemplo.com` }; await recuperar(n, { action: 'recovery_request', ...alvo }, { action: 'recovery_confirm', ...alvo }); }
  for (const n of ['caio', 'davi']) await recuperar(n, { action: 'recover_request', identity: n }, { action: 'recover_confirm', identity: n });
  const ligacao = Object.fromEntries(JSON.parse(await s.file()).accounts.map(a => [a.username, a.googleSub || '']));
  assert.deepEqual(ligacao, { ana: '', bia: 'google-de-bia', caio: '', davi: 'google-de-davi' });
});
