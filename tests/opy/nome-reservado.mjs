// Os @ que o servidor reserva para a administração (OPY_ADMIN_USERNAMES): nem o cadastro nem a troca de @ os entregam. Quem já tem um continua com ele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, seedComConta } from './helpers-server.mjs';
import { initialState } from '../../preview/server/store.mjs';
import { usernameCheck, extrasAction } from '../../preview/server/extras.mjs';

const SENHA = 'Senha-de-teste-2026', RESERVADO = 'Este @ é reservado.', EM_USO = 'Este @ já está em uso.';
const comLista = (t, lista) => { const antes = process.env.OPY_ADMIN_USERNAMES; t.after(() => { if (antes === undefined) delete process.env.OPY_ADMIN_USERNAMES; else process.env.OPY_ADMIN_USERNAMES = antes; }); process.env.OPY_ADMIN_USERNAMES = lista; };

test('@ da administração: recusado a quem não o tem, com ou sem conta que o use e qualquer que seja a escrita', t => {
  comLista(t, ' chefe , CACIQUE,,suporte');
  const eu = { id: 'eu', username: 'ana' }, livre = { accounts: [eu] }, usado = { accounts: [eu], staffUsernamesUsed: ['chefe'] }, ocupado = { accounts: [eu, { id: 'dona', username: 'chefe' }] };
  for (const [nome, state] of Object.entries({ livre, usado, ocupado })) for (const conta of [null, eu]) for (const escrita of ['chefe', 'CHEFE', '@chefe', ' @@Chefe '])
    assert.deepEqual(usernameCheck(state, conta, escrita), { ok: false, reason: EM_USO }, `${nome}, ${conta ? 'troca' : 'cadastro'}: ${escrita}`);
  assert.equal(usernameCheck(livre, null, 'cacique').ok, false, 'a lista pode estar em maiúsculas');
  assert.equal(usernameCheck(livre, null, 'suporte').ok, false, 'também um @ que já era reservado para todos');
});

test('@ da administração: os parecidos e os de fora da lista continuam livres; sem lista nada muda', t => {
  comLista(t, 'chefe');
  const state = { accounts: [{ id: 'a', username: 'ana' }] };
  for (const nome of ['chefe1', 'chef', 'o.chefe', 'ana_nova']) assert.deepEqual(usernameCheck(state, null, nome), { ok: true, username: nome });
  assert.equal(usernameCheck(state, null, 'ana').reason, EM_USO);
  process.env.OPY_ADMIN_USERNAMES = '';
  assert.equal(usernameCheck(state, null, 'chefe').ok, true);
  assert.equal(usernameCheck(state, null, 'admin').reason, RESERVADO);
});

test('@ da administração: quem o tem fica com ele; se o trocar, já não o recupera', t => {
  comLista(t, 'chefe,cacique');
  const dona = { id: 'dona', username: 'chefe' }, state = { accounts: [dona] };
  assert.equal(usernameCheck(state, dona, 'chefe').reason, 'Este já é o seu @.');
  assert.throws(() => extrasAction(state, dona, { action: 'username_change', username: 'cacique' }), e => e.status === 409, 'nem para outro da lista');
  extrasAction(state, dona, { action: 'username_change', username: 'novo_nome' });
  assert.equal(dona.username, 'novo_nome'); assert.deepEqual(state.staffUsernamesUsed, ['chefe']);
  dona.usernameChangedAt = 0; state.usernameHistory = [];
  assert.throws(() => extrasAction(state, dona, { action: 'username_change', username: 'chefe' }), e => e.status === 409 && e.message === EM_USO);
  assert.equal(dona.username, 'novo_nome');
});

test('@ da administração no servidor: cadastro, consulta e troca recusam e nada se grava; a conta que já o tem entra e administra', async t => {
  const s = await startServer({ seed: seedComConta(initialState(), 'chefe', SENHA), env: { OPY_ADMIN_USERNAMES: 'chefe,vaga' } }); t.after(() => s.stop());
  const cadastro = username => s.api({ action: 'register', acceptTerms: true, username, name: 'Pessoa', password: SENHA, contact: `${username.toLowerCase()}@teste.com` });
  const painel = async cookie => (await s.get('/api/community?view=admin', { cookie })).status;
  for (const nome of ['vaga', 'VAGA']) { const r = await cadastro(nome); assert.equal(r.status, 409, nome); assert.equal(r.cookie, '', nome); }
  const consulta = (await s.get('/api/community?view=username_available&u=vaga')).data; assert.equal(consulta.ok, false); assert.equal(consulta.reason, EM_USO, 'a mesma resposta de qualquer @ ocupado');
  const { status, cookie } = await cadastro('comum'); assert.equal(status, 200);
  const troca = await s.api({ action: 'username_change', username: 'vaga' }, { cookie });
  assert.equal(troca.status, 409); assert.equal(troca.data.error, EM_USO); assert.equal(await painel(cookie), 403);
  assert.equal((await s.api({ action: 'username_change', username: 'comum2' }, { cookie })).status, 200, 'a recusa não gasta a troca');
  const entrada = await s.api({ action: 'login', username: 'chefe', password: SENHA });
  assert.equal(entrada.status, 200); assert.equal(await painel(entrada.cookie), 200);
  assert.deepEqual(JSON.parse(await s.file()).accounts.map(a => a.username).sort(), ['chefe', 'comum2']);
});
