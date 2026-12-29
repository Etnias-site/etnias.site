// Entrar com Google pela primeira vez: o @ nasce do e-mail, mas nunca é um dos @ da administração do servidor. O Google é simulado: nada sai da máquina.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startGoogleAuth, handleGoogleCallback } from '../../preview/server/google-auth.mjs';
import { roleOf } from '../../preview/server/admin.mjs';
import { teamEntryOf } from '../../preview/server/rbac.mjs';

const secret = 'segredo-de-teste-com-mais-de-32-caracteres', google = { OPY_GOOGLE_CLIENT_ID: 'cliente', OPY_GOOGLE_CLIENT_SECRET: 'segredo' };
const resposta = () => ({ h: {}, setHeader(k, v) { this.h[k.toLowerCase()] = v; }, end() {} });

async function entrar(email, { listas = {}, contas = [], name = 'Pessoa Nova', porArgumento = true } = {}) {
  const env = { ...google, ...listas }, passa = porArgumento ? { env } : {};
  const state = { accounts: structuredClone(contas) }, headers = { host: 'etnias.teste' }, ida = resposta(), volta = resposta();
  startGoogleAuth({ url: '/api/auth/google/start?next=/', headers }, ida, { secret, ...passa });
  const cookie = [].concat(ida.h['set-cookie'])[0].split(';')[0], sinal = new URL(ida.h.location).searchParams.get('state');
  await handleGoogleCallback({ url: `/api/auth/google/callback?code=c&state=${sinal}`, headers: { ...headers, cookie } }, volta, {
    secret, ...passa, fetchImpl: async url => Response.json(url.includes('/token') ? { access_token: 'x' } : { sub: `google-${email}`, email, email_verified: true, name }),
    transact: async fn => fn(state), createSession: async id => ({ token: id, session: { id: 's' } }), cookieHeader: t => `sessao=${t}`,
    createTwoFactorChallenge: () => 'desafio', stampSession() {}, reactivateOnLogin() {}, addSession: (a, s) => (a.sessions ||= []).push(s), isSuspended: () => false
  });
  const sessao = [].concat(volta.h['set-cookie']).find(c => c.startsWith('sessao='))?.slice(7), conta = state.accounts.find(a => a.id === sessao);
  return { state, conta, para: volta.h.location, papel: roleOf(conta, env), equipe: teamEntryOf(state, conta, env) };
}

test('Google: um @ da administração nunca é dado a uma conta nova, qualquer que seja a forma do e-mail', async () => {
  const casos = {
    'igual ao @': ['chefe@exemplo.com', 'chefe', 'chefe1'],
    'maiúsculas no e-mail': ['CheFe@exemplo.com', 'chefe', 'chefe1'],
    'lista com espaços, maiúsculas e vários @': ['chefe@exemplo.com', 'outra, CHEFE ,mais', 'chefe1'],
    'símbolos que o @ não aceita': ['_che+fe@exemplo.com', 'chefe', 'chefe1'],
    'e-mail curto, completado': ['jo@exemplo.com', 'userjo', 'userjo1'],
    'e-mail comprido, cortado': ['administracao.geral.etnias@exemplo.com', 'administracao.gera', 'administracao.gera1'],
    'o número seguinte também é da administração': ['chefe@exemplo.com', 'chefe,chefe1,chefe2', 'chefe3']
  };
  for (const [nome, [email, lista, esperado]] of Object.entries(casos)) {
    const r = await entrar(email, { listas: { OPY_ADMIN_USERNAMES: lista } });
    assert.equal(r.para, '/', nome); assert.equal(r.conta.username, esperado, nome); assert.equal(r.papel, '', nome); assert.equal(r.equipe, null, nome);
  }
});

test('Google: o @ da administração continua reservado depois de a conta que o tinha sair, e soma-se aos já ocupados', async () => {
  const listas = { OPY_ADMIN_USERNAMES: 'chefe' };
  const r = await entrar('chefe@exemplo.com', { listas, contas: [{ id: 'a', username: 'chefe1' }, { id: 'b', username: 'Chefe2' }] });
  assert.equal(r.conta.username, 'chefe3'); assert.equal(r.papel, ''); assert.equal(r.state.accounts.length, 3);
});

test('Google: um e-mail igual a um ID da administração não dá papel nem repete o ID', async () => {
  for (const id of ['chefe', 'a0000000-0000-4000-8000-000000000001']) {
    const r = await entrar(`${id}@exemplo.com`, { listas: { OPY_ADMIN_IDS: id } });
    assert.notEqual(r.conta.id, id); assert.equal(r.papel, ''); assert.equal(r.equipe, null);
  }
});

test('Google: as listas lidas do ambiente do servidor valem do mesmo modo', async t => {
  const novas = { ...google, OPY_ADMIN_USERNAMES: 'chefe' }, antes = Object.fromEntries(Object.keys(novas).map(k => [k, process.env[k]]));
  t.after(() => { for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  Object.assign(process.env, novas);
  const r = await entrar('chefe@exemplo.com', { listas: { OPY_ADMIN_USERNAMES: 'chefe' }, porArgumento: false });
  assert.equal(r.conta.username, 'chefe1'); assert.equal(r.papel, '');
});

test('Google: fora da administração, o @ continua a sair do e-mail; quem já é da administração entra na própria conta', async () => {
  assert.equal((await entrar('chefe@exemplo.com')).conta.username, 'chefe');
  assert.equal((await entrar('chefe2@exemplo.com', { listas: { OPY_ADMIN_USERNAMES: 'chefe' } })).conta.username, 'chefe2');
  assert.equal((await entrar('ana@exemplo.com', { contas: [{ id: 'a', username: 'ana' }] })).conta.username, 'ana1');
  const dona = await entrar('chefe@exemplo.com', { listas: { OPY_ADMIN_USERNAMES: 'chefe' }, contas: [{ id: 'dona', username: 'chefe', googleKey: 'chefe@exemplo.com', emailVerifiedAt: 1 }] });
  assert.equal(dona.conta.id, 'dona'); assert.equal(dona.conta.username, 'chefe'); assert.equal(dona.papel, 'admin'); assert.equal(dona.state.accounts.length, 1);
});
