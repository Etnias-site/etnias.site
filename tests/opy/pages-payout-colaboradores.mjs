import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pageAction, pageView } from '../../preview/server/pages.mjs';

const owner = { id: 'u-owner', name: 'Dono da Página', username: 'donopag', role: 'member' };
const colab = { id: 'u-colab', name: 'Maria Gestora', username: 'mariagestora', role: 'member' };
const semUser = { id: 'u-semuser', name: 'João Sem Arroba', username: '', role: 'member' };
const platAdmin = { id: 'u-plat', name: 'Admin Etnias', username: 'adminetnias', role: 'admin' };

const state = {
  accounts: [owner, colab, semUser, platAdmin],
  pages: [],
  posts: [],
  events: [],
  marketProducts: [],
  marketOrders: [],
  notifications: []
};

// 1. Cria página de divulgação (shopEnabled: false)
const created = pageAction(state, owner, {
  action: 'page_create',
  pageType: 'divulgacao',
  name: 'Casa Cultural Teste',
  category: 'Projeto cultural',
  about: 'Página de teste para repasses e colaboradores.'
});
assert.ok(created.pageId);
const p = state.pages.find(x => x.id === created.pageId);
assert.equal(p.shopEnabled, false);

// 2. Salva forma de recebimento (PIX) mesmo antes de ativar o modo Loja e ativa loja junto (enableShop: true)
const payRes = pageAction(state, owner, {
  action: 'page_payout_account_save',
  pageId: p.id,
  enableShop: true,
  method: 'pix',
  holderName: 'Associação Cultural Teste',
  holderDocument: '12345678901',
  pixKeyType: 'cpf',
  pixKey: '12345678901'
});
assert.equal(payRes.payoutAccount.method, 'pix');
assert.equal(p.shopEnabled, true);
assert.equal(p.pageType, 'vendas');

const viewOwner = pageView(state, owner, p.id);
assert.equal(viewOwner.payoutAccount?.pixKey, '12345678901');
assert.equal(viewOwner.canManageAdmins, true);

// 3. Adiciona colaborador como Administração da página via userId (funciona até sem @username)
pageAction(state, owner, {
  action: 'page_role',
  pageId: p.id,
  userId: semUser.id,
  role: 'admin'
});
const viewSemUser = pageView(state, semUser, p.id);
assert.equal(viewSemUser.role, 'admin');
assert.equal(viewSemUser.canEdit, true, 'Colaborador com função Administração deve poder administrar a página');

// 4. Admin da plataforma também pode atribuir função Administração por nome
const viewPlat = pageView(state, platAdmin, p.id);
assert.equal(viewPlat.canManageAdmins, true);
pageAction(state, platAdmin, {
  action: 'page_role',
  pageId: p.id,
  username: 'Maria Gestora',
  role: 'admin'
});
assert.equal(p.roles[colab.id], 'admin');

// 5. Frontend pages.js cria <select> de verdade quando opts.select é usado
const front = await readFile(resolve('preview/pages.js'), 'utf8');
assert.match(front, /document\.createElement\(opts\.select \? 'select'/, 'input() deve criar <select> para opts.select');

console.log('OK pages-payout-colaboradores: forma de pagamento + busca/função de colaboradores validados.');
