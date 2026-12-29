// Recuperar a conta deixa como acesso o contato usado e a senha nova; o resto sai e a pessoa vê o que saiu.
// Servidor real; só a entrega do código é simulada.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { startServer } from './helpers-server.mjs';
import { hashPassword } from '../../preview/server/session.mjs';
import { codeAt, createTwoFactorChallenge, newBackupCodes, newSecret, verifyTwoFactorChallenge } from '../../preview/server/totp.mjs';

const ANTES = 'Senha-antiga-2026', DEPOIS = 'Senha-nova-2026', SEGREDO = 'teste-acesso-segredo-longo-2026-xxxxxxxxxxxx';
const senha = hashPassword(ANTES), reserva = newBackupCodes();
const conta = (username, extra) => ({ id: randomUUID(), username, name: username, password: senha, googleKey: `${username}@exemplo.com`, phone: '', country: 'BR', createdAt: 1, sessions: [], ...extra });
const duasEtapas = () => ({ secret: newSecret(), enabledAt: 1, lastStep: -1, backup: reserva.hashes });
const aviso = nome => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${nome}`, keys: { p256dh: 'a', auth: 'b' } });

async function site(t, seed, env = {}) {
  // Só as entregas (POST) contam: há programas que sondam as portas locais, e um pedido sem corpo não pode derrubar o teste.
  const recebidos = [], hook = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { if (q.method === 'POST') recebidos.push(JSON.parse(b)); r.end('{}'); }); });
  await new Promise(r => hook.listen(0, '127.0.0.1', r)); t.after(() => { hook.closeAllConnections(); hook.close(); });
  const s = await startServer({ seed, env: { OPY_SESSION_SECRET: SEGREDO, OPY_CODE_WEBHOOK_URL: `http://127.0.0.1:${hook.address().port}/`, OPY_STORAGE_ENGINE: 'sqlite', OPY_ADMIN_USERNAMES: '', OPY_ADMIN_IDS: '', ...env } });
  t.after(() => s.stop());
  let n = 0;
  const api = (body, cookie = '') => s.api(body, { cookie, ip: `10.8.${n >> 8}.${n++ & 255}` });
  const entrar = (username, password, code) => api({ action: 'login', username, password, ...(code ? { code } : {}) });
  const painel = async cookie => { const r = await s.get('/api/community?view=account', { cookie }); return r.status === 200 ? r.data : r.status; };
  const estado = async () => JSON.parse(await s.file());
  // Pede um código e espera por ele. `para` é o contato que o recebe.
  const codigo = async (pedido, para) => {
    const antes = recebidos.length; assert.equal((await api(pedido)).status, 200);
    for (let i = 0; i < 200; i++) { const r = recebidos.slice(antes).find(x => x.to === para); if (r) return r.code; await new Promise(f => setTimeout(f, 25)); }
    assert.fail(`o código para ${para} não chegou`);
  };
  const recuperar = async (channel, target, newPassword = DEPOIS) => api({ action: 'recovery_confirm', channel, target, newPassword, code: await codigo({ action: 'recovery_request', channel, target }, target) });
  const recuperarAntiga = async (identity, para) => api({ action: 'recover_confirm', identity, newPassword: DEPOIS, code: await codigo({ action: 'recover_request', identity }, para) });
  return { s, api, entrar, painel, estado, codigo, recuperar, recuperarAntiga, recebidos };
}
const CANCELADO = 'Entre novamente para continuar.'; // a recusa de um pedido anterior à senha nova, e não a de um pedido vencido
const daConta = (estado, username) => estado.accounts.find(a => a.username === username);

// Usa a conta como a pessoa a usaria: entra, junta um contato, liga os avisos e as duas etapas. Devolve o cookie da sessão aberta.
async function usarConta({ api, entrar }, username, contato) {
  let { cookie } = await entrar(username, ANTES);
  const pedir = async body => { const r = await api(body, cookie); assert.equal(r.status, 200, `${body.action}: ${JSON.stringify(r.data).slice(0, 200)}`); cookie = r.cookie || cookie; return r.data; };
  await pedir({ action: 'contact_update', password: ANTES, ...contato });
  await pedir({ action: 'push_subscribe', subscription: aviso(username) });
  const { secret } = (await pedir({ action: 'totp_setup' })).totp;
  await pedir({ action: 'totp_enable', code: codeAt(secret, Math.floor(Date.now() / 30000)) });
  return cookie;
}

test('por e-mail ou WhatsApp: fica o contato usado, sai o resto e a pessoa vê o que saiu', async t => {
  const vizinha = conta('vizinha', { phone: '+5511987650009', phoneVerifiedAt: 1, emailVerifiedAt: 1, googleSub: 'google-vizinha', totp: duasEtapas() });
  const ana = conta('ana', { googleSub: 'google-ana', emailVerifiedAt: 1 }), bia = conta('bia', { googleSub: 'google-bia', phone: '+5511987650001', phoneVerifiedAt: 1 });
  const w = await site(t, { accounts: [vizinha, ana, bia, conta('controle1'), conta('controle2')], pushSubscriptions: { [vizinha.id]: [aviso('vizinha')] } });
  const casos = [
    { nome: 'ana', controle: 'controle1@exemplo.com', junta: { phone: '+5521998887777' }, usa: ['email', 'ana@exemplo.com'], via: 'e-mail', saiu: 'telefone', outros: [['whatsapp', '+5521998887777']], fica: { email: 'ana@exemplo.com', phone: '', emailVerified: true, phoneVerified: false } },
    { nome: 'bia', controle: 'controle2@exemplo.com', junta: { email: 'outra@exemplo.com' }, usa: ['whatsapp', '+5511987650001'], via: 'WhatsApp', saiu: 'e-mail', outros: [['email', 'outra@exemplo.com'], ['email', 'bia@exemplo.com']], fica: { email: '', phone: '+5511987650001', emailVerified: false, phoneVerified: true } }
  ];
  for (const c of casos) {
    const antiga = await usarConta(w, c.nome, c.junta), antes = daConta(await w.estado(), c.nome);
    assert.ok(antes.googleSub && antes.totp?.enabledAt && antes.sessions.length, 'a conta tinha tudo antes');
    const { contact } = await w.painel(antiga); assert.ok(contact.email && contact.phone, 'e tinha os dois contatos');

    const r = await w.recuperar(...c.usa), lista = `${c.saiu}, duas etapas, avisos no aparelho, entrada com Google`;
    assert.equal(r.status, 200); assert.equal(r.data.message, `Senha redefinida. Retirado da conta: ${lista}. Veja em Configurações.`);
    assert.equal(await w.painel(antiga), 401, 'a sessão aberta terminou');
    assert.equal((await w.entrar(c.nome, ANTES)).status, 401);
    const nova = await w.entrar(c.nome, DEPOIS); assert.equal(nova.status, 200, 'entra só com a senha nova');
    const p = await w.painel(nova.cookie);
    assert.deepEqual({ email: p.contact.email, phone: p.contact.phone, emailVerified: p.contact.emailVerified, phoneVerified: p.contact.phoneVerified }, c.fica);
    assert.equal(p.twoFactor.enabled, false); assert.equal(p.sessions.length, 1);
    assert.equal(p.securityLog[0].event, 'senha_recuperada'); assert.equal(p.securityLog[0].detail, `Redefinição concluída via ${c.via}. Retirado da conta: ${lista}`, 'o registro cabe inteiro');

    for (const [channel, target] of c.outros) assert.equal((await w.api({ action: 'recovery_request', channel, target })).status, 200, 'a resposta não diz se há conta');
    await w.codigo({ action: 'recovery_request', channel: 'email', target: c.controle }, c.controle); // controle: um pedido posterior chega, logo os de cima já foram tratados
    const depois = await w.estado(), a = daConta(depois, c.nome);
    assert.equal(depois.recoveryCodes?.[a.id], undefined, 'o contato retirado não recebe código');
    assert.ok(!w.recebidos.some(x => c.outros.some(([, para]) => x.to === para)));
    assert.equal(depois.pushSubscriptions?.[a.id], undefined); assert.ok(!a.googleSub); assert.ok(!a.totp && !a.totpPending && !a.codes);
  }
  const fim = await w.estado();
  assert.deepEqual(daConta(fim, 'vizinha'), vizinha, 'as outras contas ficam como estavam');
  assert.deepEqual(fim.pushSubscriptions[vizinha.id], [aviso('vizinha')]);
  assert.equal((await w.recuperar('whatsapp', vizinha.phone)).status, 200);
  const v = daConta(await w.estado(), 'vizinha');
  assert.deepEqual([v.phone, v.googleKey, v.emailVerifiedAt], [vizinha.phone, '', undefined], 'a confirmação sai com o e-mail');
});

test('pela API antiga: a mesma regra, com o contato que recebeu o código', async t => {
  const tudo = () => ({ googleSub: `google-${randomUUID()}`, totp: duasEtapas(), totpPending: { secret: newSecret(), at: 1 } });
  const caio = conta('caio', { ...tudo(), phone: '+5521998887777', phoneVerifiedAt: 1, emailVerifiedAt: 1 }), davi = conta('davi', { ...tudo(), googleKey: '', phone: '+5511987650002', phoneVerifiedAt: 1 }), nara = conta('nara', { ...tudo(), role: 'moderator', emailVerifiedAt: 1 });
  const w = await site(t, { accounts: [caio, davi, nara], pushSubscriptions: { [caio.id]: [aviso('caio')], [davi.id]: [aviso('davi')] } });
  for (const [c, para, via, saiu, fica] of [[caio, 'caio@exemplo.com', 'e-mail', 'telefone, ', { googleKey: 'caio@exemplo.com', phone: '' }], [davi, '+5511987650002', 'WhatsApp', '', { googleKey: '', phone: '+5511987650002' }]]) {
    const r = await w.recuperarAntiga(c.username, para); assert.equal(r.status, 200); assert.deepEqual(r.data, { ok: true });
    const estado = await w.estado(), a = daConta(estado, c.username);
    assert.deepEqual({ googleKey: a.googleKey, phone: a.phone }, fica); assert.ok(!a.googleSub && !a.totp && !a.totpPending); assert.equal(estado.pushSubscriptions?.[c.id], undefined);
    assert.equal(!!a.emailVerifiedAt, para.includes('@')); assert.equal(!!a.phoneVerifiedAt, !para.includes('@'));
    assert.deepEqual(a.securityLog.map(x => [x.event, x.detail]), [['senha_recuperada', `Redefinição concluída via ${via}. Retirado da conta: ${saiu}duas etapas, avisos no aparelho, entrada com Google`]]);
    assert.equal((await w.entrar(c.username, DEPOIS)).status, 200); assert.equal((await w.entrar(c.username, ANTES)).status, 401);
  }
  assert.equal((await w.recuperarAntiga('nara', 'nara@exemplo.com')).status, 200);
  const n = daConta(await w.estado(), 'nara'); assert.deepEqual(n.totp, nara.totp, 'na equipe as duas etapas ficam'); assert.ok(!n.googleSub && !n.totpPending);
  assert.equal((await w.entrar('nara', DEPOIS)).data.needsCode, true);
});

test('sem nada a retirar, a mensagem e o registro ficam como eram', async t => {
  const w = await site(t, { accounts: [conta('eva')] });
  assert.equal((await w.recuperar('email', 'eva@exemplo.com')).data.message, 'Senha redefinida com sucesso. Agora entre com sua nova senha.');
  assert.deepEqual(daConta(await w.estado(), 'eva').securityLog.map(x => x.detail), ['Redefinição concluída via e-mail']);
});

test('recuperar por um caminho anula o código pedido pelo outro', async t => {
  const w = await site(t, { accounts: [conta('fabi', { emailVerifiedAt: 1 }), conta('gil', { emailVerifiedAt: 1 })] });
  const antigo = await w.codigo({ action: 'recover_request', identity: 'fabi' }, 'fabi@exemplo.com');
  assert.equal((await w.recuperar('email', 'fabi@exemplo.com')).status, 200);
  assert.equal((await w.api({ action: 'recover_confirm', identity: 'fabi', code: antigo, newPassword: 'Outra-senha-2026' })).status, 400);
  const alvo = { channel: 'email', target: 'gil@exemplo.com' }, novo = await w.codigo({ action: 'recovery_request', ...alvo }, 'gil@exemplo.com');
  assert.equal((await w.recuperarAntiga('gil', 'gil@exemplo.com')).status, 200);
  assert.equal((await w.api({ action: 'recovery_confirm', ...alvo, code: novo, newPassword: 'Outra-senha-2026' })).status, 400);
  for (const n of ['fabi', 'gil']) assert.equal((await w.entrar(n, DEPOIS)).status, 200, `${n} segue com a senha que escolheu`);
});

test('duas etapas: saem nas contas comuns e ficam na equipe, mesmo bloqueada ou suspensa', async t => {
  const suspensa = { suspension: { until: 0, reason: 'teste', at: 1 } }, papeis = {
    comum: false, membroorg: false, guardiaosaiu: false,
    servidor: true, admin: true, moderacao: true, apoio: true, bloqueado: true, suspenso: true, guardiao: true, guardiaopausa: true, fotografos: true, parceiro: true, orggeral: true, orgadmin: true
  };
  const contas = Object.fromEntries(Object.keys(papeis).map(n => [n, conta(n, { totp: duasEtapas(), googleSub: `google-${n}`, phone: '+5521998887777', ...(['admin', 'suspenso'].includes(n) ? { role: 'admin' } : n === 'moderacao' ? { role: 'moderator' } : {}), ...(n === 'suspenso' ? suspensa : {}) })]));
  const id = n => contas[n].id;
  const w = await site(t, {
    accounts: Object.values(contas), pushSubscriptions: Object.fromEntries(Object.keys(papeis).map(n => [id(n), [aviso(n)]])),
    adminTeam: { [id('apoio')]: { level: 'support', status: 'ativo' }, [id('bloqueado')]: { level: 'admin', status: 'bloqueado' } },
    guardiao: { gestores: [{ userId: id('guardiao'), status: 'ativo', funcao: 'moderador' }, { userId: id('guardiaopausa'), status: 'suspenso', funcao: 'moderador' }, { userId: id('guardiaosaiu'), status: 'revogado', funcao: 'moderador' }] },
    fotogravos: { adminUserIds: [id('fotografos')] },
    organization: { members: [{ id: 'm1', accountId: id('parceiro'), orgAccessLevel: 'parceiro_fotografos', status: 'active' }, { id: 'm2', accountId: id('membroorg'), orgAccessLevel: 'member', status: 'active' }, { id: 'm3', accountId: id('orggeral'), orgAccessLevel: 'general_admin', status: 'active' }, { id: 'm4', accountId: id('orgadmin'), orgAccessLevel: 'org_admin', status: 'active' }] }
  }, { OPY_ADMIN_USERNAMES: 'servidor' });
  await Promise.all(Object.entries(papeis).map(async ([n, equipe]) => {
    const r = await w.recuperar('email', `${n}@exemplo.com`); assert.equal(r.status, 200, n);
    assert.equal(r.data.message.includes('duas etapas'), !equipe, `${n}: a mensagem só fala das duas etapas quando elas saem`);
    const e = await w.entrar(n, DEPOIS);
    if (n === 'suspenso') assert.equal(e.status, 403);
    else if (!equipe) assert.equal(e.status, 200, n);
    else { assert.equal(e.status, 401, n); assert.equal(e.data.needsCode, true, `${n}: continua a pedir o código`); assert.equal((await w.entrar(n, DEPOIS, reserva.codes[0])).status, 200, `${n}: e o código serve`); }
  }));
  const estado = await w.estado();
  for (const [n, equipe] of Object.entries(papeis)) {
    const a = daConta(estado, n);
    assert.equal(!!a.totp?.enabledAt, equipe, n); assert.equal(estado.pushSubscriptions?.[a.id], undefined, n); assert.ok(!a.googleSub, n); assert.equal(a.phone, '', n);
  }
});

test('senha provisória: saem as duas etapas, os avisos e o Google, também na equipe; os contatos ficam', async t => {
  const tudo = n => ({ totp: duasEtapas(), googleSub: `google-${n}`, phone: '+5521998887777', phoneVerifiedAt: 1, emailVerifiedAt: 1 });
  const chefe = conta('chefe', { role: 'admin' }), helena = conta('helena', tudo('helena')), ivo = conta('ivo', { ...tudo('ivo'), role: 'moderator' }), servidor = conta('servidor', tudo('servidor')), joana = conta('joana');
  const w = await site(t, { accounts: [chefe, helena, ivo, servidor, joana], pushSubscriptions: Object.fromEntries([helena, ivo, servidor].map(c => [c.id, [aviso(c.username)]])) }, { OPY_ADMIN_USERNAMES: 'servidor' });
  const { cookie } = await w.entrar('chefe', ANTES), emitir = c => w.api({ action: 'admin_reset_password', userKey: `id:${c.id}`, reason: 'pediu pelo WhatsApp' }, cookie);
  for (const c of [helena, ivo]) {
    const aberta = await w.entrar(c.username, ANTES, reserva.codes[0]); assert.equal(aberta.status, 200);
    const pedido = createTwoFactorChallenge(c.id, SEGREDO), r = await emitir(c); assert.equal(r.status, 200);
    assert.equal(await w.painel(aberta.cookie), 401, 'a sessão aberta terminou');
    const entrou = await w.entrar(c.username, r.data.temporaryPassword); assert.equal(entrou.status, 200, 'entra sem o autenticador');
    assert.equal((await w.api({ action: 'login_2fa', challengeToken: pedido, code: reserva.codes[1] })).data.error, CANCELADO);
    const estado = await w.estado(), a = daConta(estado, c.username);
    assert.ok(!a.totp && !a.googleSub); assert.equal(estado.pushSubscriptions?.[c.id], undefined); assert.equal(a.role, c.role);
    assert.deepEqual([a.googleKey, a.phone, a.emailVerifiedAt, a.phoneVerifiedAt], [c.googleKey, c.phone, 1, 1]);
    assert.deepEqual(a.securityLog.map(x => [x.event, x.detail]), [['senha_provisoria', 'Senha provisória emitida pela equipe. Retirado da conta: duas etapas, avisos no aparelho, entrada com Google']]);
  }
  assert.equal((await emitir(joana)).status, 200); assert.equal((await emitir(servidor)).status, 403);
  const estado = await w.estado();
  assert.deepEqual(daConta(estado, 'joana').securityLog.map(x => x.detail), ['Senha provisória emitida pela equipe']);
  assert.deepEqual(daConta(estado, 'servidor'), servidor, 'quem é definido no servidor não muda pelo painel'); assert.equal(estado.pushSubscriptions[servidor.id].length, 1);
});

test('senha provisória na equipe: só para quem está abaixo; um superadministrador emite para qualquer integrante', async t => {
  const equipe = { // papel gravado na conta, nível e situação na equipe
    servidora: [''], dona: ['admin', 'superadmin', 'ativo'], socia: ['admin', 'superadmin', 'ativo'], parada: ['', 'superadmin', 'bloqueado'], simples: ['admin', 'superadmin', 'ativo'],
    adm: ['admin', 'admin', 'ativo'], colega: ['admin', 'admin', 'ativo'], convite: ['admin', 'admin', 'convite'], antiga: ['admin'],
    mod: ['moderator', 'moderator', 'ativo'], apoio: ['', 'support', 'ativo'], comum: ['']
  };
  const contas = Object.fromEntries(Object.entries(equipe).map(([n, [role]]) => [n, conta(n, { ...(n === 'simples' ? {} : { totp: duasEtapas() }), googleSub: `google-${n}`, ...(role ? { role } : {}) })])), id = n => contas[n].id;
  const w = await site(t, {
    accounts: Object.values(contas), pushSubscriptions: Object.fromEntries(Object.keys(equipe).map(n => [id(n), [aviso(n)]])),
    adminTeam: Object.fromEntries(Object.entries(equipe).filter(([, [, level]]) => level).map(([n, [, level, status]]) => [id(n), { level, status }]))
  }, { OPY_ADMIN_USERNAMES: 'servidora' });
  for (const [quem, recusa, aceita] of [
    ['adm', ['dona', 'simples', 'parada', 'colega', 'convite', 'antiga'], ['mod', 'apoio', 'comum']],
    ['antiga', ['dona', 'adm'], ['mod']],
    ['dona', [], ['socia', 'parada', 'adm', 'colega', 'convite', 'antiga']],
    ['servidora', [], ['dona', 'adm']]
  ]) {
    const { cookie } = await w.entrar(quem, ANTES, reserva.codes[0]), antes = await w.estado();
    const emitir = n => w.api({ action: 'admin_reset_password', userKey: `id:${id(n)}`, reason: 'perdeu o autenticador' }, cookie);
    for (const n of recusa) {
      const r = await emitir(n); assert.equal(r.status, 403, `${quem} para ${n}`);
      assert.deepEqual(r.data, { error: 'Você não pode emitir senha provisória para um integrante de nível igual ou superior ao seu. Peça a um superadministrador.' });
    }
    const depois = await w.estado();
    for (const n of recusa) { assert.deepEqual(daConta(depois, n), daConta(antes, n), `${n} fica como estava`); assert.deepEqual(depois.pushSubscriptions[id(n)], [aviso(n)]); }
    assert.deepEqual(depois.adminLog, antes.adminLog, 'a recusa não conta como emissão no registro');
    for (const n of aceita) {
      const r = await emitir(n); assert.equal(r.status, 200, `${quem} para ${n}`);
      assert.equal((await w.entrar(n, r.data.temporaryPassword)).status, 200, `${n} entra sem o autenticador`);
    }
  }
});

test('mudar o papel ou o nível: só de quem está abaixo e até um nível inferior ao próprio; um superadministrador muda o de qualquer integrante', async t => {
  const poderes = { team_add: true, team_edit_level: true }, equipe = { // papel gravado na conta, nível, situação e permissões extra
    servidora: [''], dona: ['admin', 'superadmin', 'ativo'], parada: ['', 'superadmin', 'bloqueado'],
    adm: ['admin', 'admin', 'ativo'], admcad: ['admin', 'admin', 'ativo', poderes], colega: ['admin', 'admin', 'ativo'], antiga: ['admin'], outra: ['admin'], simples: ['admin'], suspensa: ['admin'],
    mod: ['moderator', 'moderator', 'ativo'], modcad: ['moderator', 'moderator', 'ativo', poderes], modantiga: ['moderator'], modantiga2: ['moderator'], modoutra: ['moderator'], apoio: ['', 'support', 'ativo'], comum: [''], comum2: ['']
  };
  const contas = Object.fromEntries(Object.entries(equipe).map(([n, [role]]) => [n, conta(n, { ...(n === 'simples' ? {} : { totp: duasEtapas() }), emailVerifiedAt: 1, ...(role ? { role } : {}), ...(n === 'suspensa' ? { suspension: { until: 0, reason: 'teste', at: 1 } } : {}) })])), id = n => contas[n].id;
  const w = await site(t, {
    accounts: Object.values(contas),
    adminTeam: Object.fromEntries(Object.entries(equipe).filter(([, [, level]]) => level).map(([n, [, level, status, overrides]]) => [id(n), { level, status, ...(overrides ? { overrides } : {}) }]))
  }, { OPY_ADMIN_USERNAMES: 'servidora' });
  const papel = role => ({ action: 'admin_role', role }), cadastro = (level, status) => ({ action: 'admin_team_add', level, ...(status ? { status } : {}) }), edicao = level => ({ action: 'admin_team_update', level });
  const PAPEL = 'Você não pode mudar o papel de um integrante de nível igual ou superior ao seu. Peça a um superadministrador.', NIVEL = 'Você não pode alterar um integrante de nível igual ou superior ao seu.';
  const PROMOVER = 'Somente um superadministrador pode promover alguém à administração.', ATRIBUIR = 'Você só pode atribuir níveis inferiores ao seu.', SUBIR = 'Não é possível atribuir um nível igual ou superior ao seu.';
  for (const [quem, recusa, aceita] of [
    ['adm', [
      ...['antiga', 'simples', 'suspensa', 'colega', 'dona', 'parada'].flatMap(n => ['', 'moderator', 'admin'].map(r => [n, papel(r), PAPEL])),
      ...['comum', 'mod', 'modantiga'].map(n => [n, papel('admin'), PROMOVER])
    ], [['comum', papel('moderator')], ['comum', papel('')], ['mod', papel('')]]],
    ['admcad', [ // o servidor limita as ações por minuto de cada conta: a aba Equipe fica com outro administrador
      ['antiga', cadastro('support'), NIVEL], ['antiga', cadastro('support', 'convite'), NIVEL], ['simples', cadastro('moderator'), NIVEL], ['suspensa', cadastro('support'), NIVEL], ['comum', cadastro('admin'), ATRIBUIR],
      ['antiga', edicao('support'), NIVEL], ['colega', edicao('support'), NIVEL], ['dona', edicao('moderator'), NIVEL], ['mod', edicao('admin'), SUBIR]
    ], [['modantiga', cadastro('support')], ['modantiga', edicao('analyst')], ['comum2', cadastro('support')]]],
    ['antiga', [['adm', papel(''), PAPEL], ['outra', papel(''), PAPEL], ['dona', papel(''), PAPEL], ['comum', papel('admin'), PROMOVER]], [['modantiga2', papel('')]]],
    ['modcad', [['antiga', cadastro('support'), NIVEL], ['modoutra', cadastro('support'), NIVEL], ['mod', edicao('support'), NIVEL]], [['apoio', edicao('analyst')]]],
    ['dona', [], [['comum', papel('admin')], ['antiga', papel('')], ['antiga', papel('admin')], ['antiga', cadastro('support')], ['colega', edicao('moderator')], ['parada', edicao('admin')]]],
    ['servidora', [], [['outra', papel('moderator')], ['outra', papel('admin')], ['simples', cadastro('admin')]]]
  ]) {
    const { cookie } = await w.entrar(quem, ANTES, reserva.codes[0]); assert.ok(cookie, quem);
    const antes = await w.estado(), pedir = (n, corpo) => w.api({ ...corpo, userKey: `id:${id(n)}`, reason: 'teste' }, cookie);
    for (const [n, corpo, error] of recusa) {
      const r = await pedir(n, corpo), qual = `${quem} para ${n}: ${JSON.stringify(corpo)}`;
      assert.equal(r.status, 403, qual); assert.deepEqual(r.data, { error }, qual);
    }
    const depois = await w.estado();
    for (const n of new Set(recusa.map(([n]) => n))) { assert.deepEqual(daConta(depois, n), daConta(antes, n), `${n} fica como estava`); assert.deepEqual(depois.adminTeam[id(n)], antes.adminTeam[id(n)]); }
    assert.deepEqual(depois.adminLog, antes.adminLog, 'a recusa não conta como mudança no registro');
    for (const [n, corpo] of aceita) {
      const r = await pedir(n, corpo); assert.equal(r.status, 200, `${quem} para ${n}: ${JSON.stringify(corpo)} ${r.data.error || ''}`);
      const agora = await w.estado(), a = daConta(agora, n);
      if (corpo.action === 'admin_role') assert.equal(a.role || '', corpo.role); else assert.equal(agora.adminTeam[id(n)].level, corpo.level);
    }
  }
});

test('depois de um pedido recusado, a conta da equipe continua a pedir o autenticador', async t => {
  const adm = conta('adm', { role: 'admin' }), [rita, sara] = ['rita', 'sara'].map(n => conta(n, { role: 'admin', emailVerifiedAt: 1, totp: duasEtapas() }));
  const w = await site(t, { accounts: [adm, rita, sara], adminTeam: { [adm.id]: { level: 'admin', status: 'ativo', overrides: { team_add: true } } } });
  const { cookie } = await w.entrar('adm', ANTES), pedir = (c, corpo) => w.api({ ...corpo, userKey: `id:${c.id}`, reason: 'teste' }, cookie);
  for (const [c, primeiro] of [[rita, { action: 'admin_role', role: '' }], [sara, { action: 'admin_team_add', level: 'support' }]]) {
    assert.equal((await pedir(c, primeiro)).status, 403, c.username);
    const r = await pedir(c, { action: 'admin_reset_password' }); assert.equal(r.status, 403, c.username); assert.equal(r.data.temporaryPassword, undefined);
    assert.equal((await w.recuperar('email', `${c.username}@exemplo.com`)).status, 200);
    assert.equal((await w.entrar(c.username, DEPOIS)).data.needsCode, true, `${c.username}: a recuperação mantém as duas etapas`);
    assert.equal((await w.entrar(c.username, DEPOIS, reserva.codes[0])).status, 200, 'e a pessoa entra com o autenticador');
  }
});

test('a senha nova cancela o pedido de código que estava à espera', async t => {
  const T = Date.now() - 60e3, lia = conta('lia', { role: 'admin', totp: duasEtapas(), passwordChangedAt: T }), [malu, nina, olga] = ['malu', 'nina', 'olga'].map(n => conta(n, { role: 'admin', emailVerifiedAt: 1, totp: duasEtapas() }));
  const w = await site(t, { accounts: [lia, malu, nina, olga] });
  // O servidor é outro processo, e no Windows os dois relógios chegam a diferir 16 ms: os pedidos levam 1 s de folga ou a hora que ele gravou.
  const usar = (c, criadoEm, i) => w.api({ action: 'login_2fa', challengeToken: createTwoFactorChallenge(c.id, SEGREDO, criadoEm), code: reserva.codes[i] }).then(r => r.data.error || r.status);
  assert.equal(await usar(lia, T - 1, 0), CANCELADO); assert.equal(await usar(lia, T, 0), CANCELADO); assert.equal(await usar(lia, T + 1, 0), 200, 'o pedido posterior serve');
  assert.equal(await usar(malu, Date.now() - 1e3, 0), 200, 'quem nunca trocou a senha entra');
  for (const [c, mudar] of [
    [malu, () => w.recuperar('email', 'malu@exemplo.com')], [nina, () => w.recuperarAntiga('nina', 'nina@exemplo.com')],
    [olga, async () => w.api({ action: 'password_change', current: ANTES, next: DEPOIS }, (await w.entrar('olga', ANTES, reserva.codes[2])).cookie)]
  ]) {
    const antes = Date.now() - 1e3; assert.equal((await mudar()).status, 200, c.username);
    assert.equal(await usar(c, antes, 1), CANCELADO, c.username);
    const { passwordChangedAt } = daConta(await w.estado(), c.username);
    assert.equal(await usar(c, passwordChangedAt + 1, 1), 200, `${c.username}: e o código recusado não foi gasto`);
  }
  // O pedido sabe quando foi criado, seja qual for o prazo.
  assert.equal(verifyTwoFactorChallenge(createTwoFactorChallenge(malu.id, SEGREDO, T), SEGREDO, T + 1).createdAt, T);
});
