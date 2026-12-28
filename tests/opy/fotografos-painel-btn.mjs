import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ensureOrganization, orgAction } from '../../preview/server/organization.mjs';
import { isFotogravosAdmin } from '../../preview/server/fotogravos.mjs';

describe('Fotógrafos Indígenas — acesso ao botão do painel no perfil', () => {
  it('libera canManageFotografos para Parceiro da Organização e bloqueia usuário comum', () => {
    const state = {
      accounts: [
        { id: 'u-admin', name: 'Admin', username: 'admin_etnias', email: 'admin@etnias.site', role: 'admin', status: 'active' },
        { id: 'u-p', name: 'Parceiro Foto', username: 'parceiro_foto', email: 'p@etnias.site', role: 'user', status: 'active' },
        { id: 'u-c', name: 'Comum', username: 'comum', email: 'c@etnias.site', role: 'user', status: 'active' }
      ],
      posts: [],
      notifications: []
    };
    ensureOrganization(state);
    const env = { OPY_ADMIN_ACCOUNTS: 'admin_etnias' };

    orgAction(state, state.accounts[0], {
      action: 'org_member_save',
      fullName: 'Parceiro Foto',
      orgAccessLevel: 'parceiro_fotografos',
      accountId: '@parceiro_foto'
    }, env);

    assert.equal(isFotogravosAdmin(state, state.accounts[1]), true);
    assert.equal(isFotogravosAdmin(state, state.accounts[2]), false);
  });
});
