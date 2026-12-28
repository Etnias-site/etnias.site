// Recuperação pela API antiga e entrada com Google a meio de uma recuperação. Nada sai da máquina.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from './helpers-server.mjs';
import { startGoogleAuth, handleGoogleCallback, emailConfirmed } from '../../preview/server/google-auth.mjs';

const SENHA = 'Senha-de-teste-2026', NOVA = 'Outra-senha-2026', FONE = '11987654321', EMAIL = 'ana@exemplo.com';
const dorme = ms => new Promise(r => setTimeout(r, ms));

test('API antiga: o código recebido por e-mail marca o e-mail como confirmado, mesmo com o telefone já confirmado', async t => {
  const recebidos = [];
  const provedor = http.createServer((req, res) => { let raw = ''; req.on('data', d => raw += d); req.on('end', () => { recebidos.push(JSON.parse(raw)); res.end('{}'); }); });
  await new Promise(r => provedor.listen(0, '127.0.0.1', r)); t.after(() => { provedor.closeAllConnections(); provedor.close(); });
  const s = await startServer({ env: { OPY_CODE_WEBHOOK_URL: `http://127.0.0.1:${provedor.address().port}/`, OPY_STORAGE_ENGINE: 'sqlite' } });
  t.after(() => s.stop());
  let cookie = '';
  const api = async body => { const r = await s.api(body, { cookie }); if (r.cookie.includes('=')) cookie = r.cookie; assert.equal(r.status, 200, body.action); return r; };
  const codigoDe = async pedido => { const n = recebidos.length; await api(pedido); for (let i = 0; i < 200 && recebidos.length === n; i++) await dorme(25); return recebidos[n]?.code; };
  await api({ action: 'register', acceptTerms: true, username: 'ana', name: 'Ana', password: SENHA, contact: 'velho@exemplo.com', phone: FONE });
  const whats = await codigoDe({ action: 'recovery_request', channel: 'whatsapp', target: FONE });
  await api({ action: 'recovery_confirm', channel: 'whatsapp', target: FONE, code: whats, newPassword: SENHA });
  await api({ action: 'login', username: 'ana', password: SENHA });
  await api({ action: 'contact_update', password: SENHA, email: EMAIL });
  const code = await codigoDe({ action: 'recover_request', identity: EMAIL });
  await api({ action: 'recover_confirm', identity: EMAIL, code, newPassword: NOVA });
  await api({ action: 'login', username: 'ana', password: NOVA });
  // Tirar o telefone apaga a marca geral; fica só o que foi confirmado no próprio e-mail.
  await api({ action: 'contact_update', password: NOVA, phone: '' });
  const conta = (await s.get('/api/community?view=account', { cookie })).data.contact;
  assert.equal(conta.emailVerified, true);
});

test('Google: ligação retirada a meio da entrada não dá sessão à conta', async () => {
  const env = { OPY_GOOGLE_CLIENT_ID: 'cliente', OPY_GOOGLE_CLIENT_SECRET: 'segredo' }, secret = 'segredo-de-teste-com-mais-de-32-caracteres';
  const resposta = () => ({ h: {}, setHeader(k, v) { this.h[k.toLowerCase()] = v; }, end() {} });
  const conta = { id: 'conta-1', googleKey: EMAIL, googleSub: 'outro-google' };
  const state = { accounts: [conta] };
  let vez = 0;
  const headers = { host: 'etnias.teste' }, ida = resposta();
  startGoogleAuth({ url: '/api/auth/google/start?next=/', headers }, ida, { secret, env });
  const cookie = [].concat(ida.h['set-cookie'])[0].split(';')[0], sinal = new URL(ida.h.location).searchParams.get('state');
  await handleGoogleCallback({ url: `/api/auth/google/callback?code=c&state=${sinal}`, headers: { ...headers, cookie } }, resposta(), {
    secret, env,
    fetchImpl: async url => Response.json(url.includes('/token') ? { access_token: 'x' } : { sub: 'outro-google', email: 'x@exemplo.com', email_verified: true }),
    // Entre a primeira e a segunda gravação, a dona recupera a conta.
    transact: async fn => { if (++vez === 2) { delete conta.googleSub; conta.sessions = []; } return fn(state); },
    createSession: async id => ({ token: id, session: { id: 's' } }), cookieHeader: t => `sessao=${t}`,
    createTwoFactorChallenge: () => 'd', stampSession() {}, reactivateOnLogin() {}, addSession: (a, x) => (a.sessions ||= []).push(x), isSuspended: () => false
  });
  assert.equal(vez, 2); assert.deepEqual(conta.sessions || [], []); assert.equal(emailConfirmed(conta), false);
});
