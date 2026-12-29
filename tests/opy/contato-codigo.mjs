// O código de 6 dígitos vale só para o contato que o recebeu. Servidor real, provedor local e motor SQLite, como em produção.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer } from './helpers-server.mjs';
import { issueCode, checkCode } from '../../preview/server/recovery.mjs';

const SENHA = 'Senha-de-teste-2026', NOVA = 'Outra-senha-2026', ANA = 'ana@exemplo.com', OUTRO = 'outro@exemplo.com';
const dorme = ms => new Promise(r => setTimeout(r, ms));

async function montar(t) {
  const recebidos = [];
  const provedor = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => raw += d); req.on('end', () => { recebidos.push(JSON.parse(raw)); res.end('{}'); });
  });
  await new Promise(r => provedor.listen(0, '127.0.0.1', r)); t.after(() => { provedor.closeAllConnections(); provedor.close(); });
  const s = await startServer({ env: { OPY_CODE_WEBHOOK_URL: `http://127.0.0.1:${provedor.address().port}/`, OPY_STORAGE_ENGINE: 'sqlite' } });
  t.after(() => s.stop());
  let cookie = '';
  // Trocar de contato renova a sessão: fica sempre o último cookie recebido.
  const api = async body => { const r = await s.api(body, { cookie }); if (r.cookie.includes('=')) cookie = r.cookie; return r; };
  const criar = await api({ action: 'register', acceptTerms: true, username: 'ana', name: 'Ana', password: SENHA, contact: ANA });
  assert.equal(criar.status, 200);
  return {
    api,
    trocar: async dados => assert.equal((await api({ action: 'contact_update', password: SENHA, ...dados })).status, 200),
    contato: async () => (await s.get('/api/community?view=account', { cookie })).data.contact,
    // Faz o pedido e devolve o código que chegou ao provedor.
    codigoDe: async pedido => {
      const antes = recebidos.length; assert.equal((await api(pedido)).status, 200);
      for (let i = 0; i < 200 && recebidos.length === antes; i++) await dorme(25);
      return recebidos[antes]?.code;
    }
  };
}

test('contato: o código confirma só o e-mail que o recebeu', async t => {
  const { api, trocar, contato, codigoDe } = await montar(t);
  const code = await codigoDe({ action: 'contact_verify_request' }); assert.match(code, /^\d{6}$/);
  const confirmar = async () => (await api({ action: 'contact_verify_confirm', code })).status;
  await trocar({ email: OUTRO });
  assert.equal(await confirmar(), 400); assert.equal((await contato()).verified, false);
  await trocar({ email: ANA });
  assert.equal(await confirmar(), 200); assert.equal((await contato()).verified, true);
});

test('contato: o código fica preso ao contato em todas as finalidades', () => {
  const casos = [
    ['outro e-mail', { googleKey: ANA }, { googleKey: OUTRO }],
    ['outro telefone', { phone: '+5511912345678' }, { phone: '+5511987654321' }],
    ['de telefone para e-mail', { phone: '+5511912345678' }, { phone: '+5511912345678', googleKey: ANA }]
  ];
  for (const finalidade of ['verify', 'recover']) for (const [nome, antes, depois] of casos) {
    const conta = { id: 'conta-1', ...antes }, code = issueCode(conta, finalidade, 'segredo');
    const trocada = { id: 'conta-1', ...depois, codes: structuredClone(conta.codes) };
    assert.equal(checkCode(trocada, finalidade, code, 'segredo'), 'wrong', `${finalidade}: ${nome}`);
    assert.equal(trocada.codes[finalidade].attempts, 1, 'conta como tentativa');
    assert.equal(checkCode(conta, finalidade, code, 'segredo'), 'ok', `${finalidade}: o próprio contato`);
  }
});

test('contato: recuperar a senha confirma só o canal usado', async t => {
  const { api, trocar, contato, codigoDe } = await montar(t);
  const fone = '11912345678'; await trocar({ email: ANA, phone: fone });
  const recuperar = async (channel, target) => {
    const code = await codigoDe({ action: 'recovery_request', channel, target });
    assert.equal((await api({ action: 'recovery_confirm', channel, target, code, newPassword: NOVA })).status, 200);
    assert.equal((await api({ action: 'login', username: 'ana', password: NOVA })).status, 200);
    const { emailVerified, phoneVerified } = await contato(); return { emailVerified, phoneVerified };
  };
  assert.deepEqual(await recuperar('whatsapp', fone), { emailVerified: false, phoneVerified: true });
});

test('contato: o estado segue o contato mostrado', async t => {
  const { api, trocar, contato, codigoDe } = await montar(t);
  const fone = '11912345678'; await trocar({ email: OUTRO, phone: fone });
  const code = await codigoDe({ action: 'recovery_request', channel: 'whatsapp', target: fone });
  assert.equal((await api({ action: 'recovery_confirm', channel: 'whatsapp', target: fone, code, newPassword: NOVA })).status, 200);
  assert.equal((await api({ action: 'login', username: 'ana', password: NOVA })).status, 200);
  await trocar({ password: NOVA, email: OUTRO, phone: fone }); // a recuperação retira o contato não usado: a pessoa cadastra o e-mail de novo
  const c = await contato(); assert.equal(c.channel, 'email'); assert.equal(c.verified, false); assert.equal(c.phoneVerified, true);
});
