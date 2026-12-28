import test from 'node:test';
import assert from 'node:assert/strict';
import { rbacAction, ADMIN_LEVELS } from '../../preview/server/rbac.mjs';
import { adminView, adminAction } from '../../preview/server/admin.mjs';
import { isFotogravosAdmin, fotogravosAction } from '../../preview/server/fotogravos.mjs';
import { orgAction, ORG_ACCESS_LEVELS } from '../../preview/server/organization.mjs';

test('Parceiro: gerencia Fotógrafos Indígenas sem acesso ao painel geral ou chat admin e perde acesso ao bloquear', () => {
  assert.ok(ADMIN_LEVELS.some(l => l.id === 'parceiro' && l.label === 'Parceiro'));

  const state = {
    accounts: [
      { id: 'adm-1', name: 'Cacique Admin', username: 'admin', role: 'admin' },
      { id: 'parc-1', name: 'Parceiro Fotografia', username: 'parceiro_foto' },
      { id: 'fot-1', name: 'Fotógrafa Tainá', username: 'taina_foto' },
    ],
  };
  const admin = state.accounts[0];
  const parceiro = state.accounts[1];
  const fotografa = state.accounts[2];
  const env = { OPY_ADMIN_IDS: 'adm-1' };

  // Cadastra como Parceiro na Equipe administrativa
  rbacAction(state, admin, { action: 'admin_team_add', accountId: parceiro.id, level: 'parceiro' }, env);
  assert.equal(isFotogravosAdmin(state, parceiro), true);

  // Parceiro NÃO acessa o painel geral / chat interno da administração
  assert.throws(() => adminView(state, parceiro), /Parceiro/i);
  assert.throws(() => adminAction(state, parceiro, { action: 'announcement_create', text: 'x' }), /Parceiro/i);

  // Fotógrafa envia cadastro e Parceiro aprova o perfil + cria categoria
  const app = fotogravosAction(state, fotografa, {
    action: 'fotogravos_photographer_apply',
    displayName: 'Tainá Fotos',
    povo: 'Tupinambá',
    cidadeUf: 'Belém · PA',
    bio: 'Fotografia documental indígena na Amazônia.',
    autorizacaoDireitos: true,
  });
  const ph = state.fotogravos.photographers.find(p => p.userId === fotografa.id);
  assert.equal(ph?.status, 'em_analise');

  const decided = fotogravosAction(state, parceiro, {
    action: 'fotogravos_admin_photographer_decide',
    id: ph.id,
    status: 'aprovado',
  });
  assert.equal(decided.fotogravos.admin.photographers.find(p => p.userId === fotografa.id)?.status, 'aprovado');

  const cat = fotogravosAction(state, parceiro, {
    action: 'fotogravos_admin_category_save',
    label: 'Ilha do Marajó',
  });
  assert.ok(cat.fotogravos.categories.some(c => c.label === 'Ilha do Marajó'));

  // Bloqueio na Equipe revoga imediatamente o acesso do Parceiro
  rbacAction(state, admin, { action: 'admin_team_block', accountId: parceiro.id, reason: 'Fim da parceria' }, env);
  assert.equal(isFotogravosAdmin(state, parceiro), false);
});

test('Organização Etnias: Parceiro (Fotógrafos Indígenas) gerencia Fotógrafos e NÃO entra no Chat dos Administradores', () => {
  assert.ok(ORG_ACCESS_LEVELS.some(l => l.id === 'parceiro_fotografos'));

  const state = {
    accounts: [
      { id: 'adm-1', name: 'Cacique Admin', username: 'admin', role: 'admin' },
      { id: 'org-parc-1', name: 'Parceiro Org Foto', username: 'parc_org' },
      { id: 'rbac-parc-1', name: 'Parceiro RBAC Foto', username: 'parc_rbac' },
    ],
  };
  const admin = state.accounts[0];
  const orgParc = state.accounts[1];
  const rbacParc = state.accounts[2];
  const env = { OPY_ADMIN_IDS: 'adm-1' };

  // 1) Cadastra via Organização Etnias com orgAccessLevel = parceiro_fotografos
  const saved = orgAction(state, admin, {
    action: 'org_member_save',
    fullName: 'Parceiro Org Foto',
    accountId: orgParc.id,
    bondTypeId: 'parceiro',
    orgAccessLevel: 'parceiro_fotografos',
    status: 'active',
  }, env);
  assert.equal(isFotogravosAdmin(state, orgParc), true);
  assert.throws(() => adminView(state, orgParc), /equipe administrativa/i);

  // 2) Cadastra via RBAC como parceiro
  rbacAction(state, admin, { action: 'admin_team_add', accountId: rbacParc.id, level: 'parceiro' }, env);

  // 3) Abre Chat dos Administradores (group:org-admins): NENHUM parceiro pode ser incluído!
  orgAction(state, admin, { action: 'org_admin_chat' }, env);
  const chatGroup = state.chatGroups.find(g => g.id === 'org-admins');
  assert.ok(chatGroup);
  assert.equal(chatGroup.members.includes(`id:${admin.id}`), true);
  assert.equal(chatGroup.members.includes(`id:${orgParc.id}`), false);
  assert.equal(chatGroup.members.includes(`id:${rbacParc.id}`), false);

  // 4) Afastar integrante na Organização revoga imediatamente o acesso a Fotógrafos
  const mem = state.organization.members.find(m => m.accountId === orgParc.id);
  orgAction(state, admin, { action: 'org_member_status', id: mem.id, status: 'leave' }, env);
  assert.equal(isFotogravosAdmin(state, orgParc), false);
});
