import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fotogravosView, fotogravosAction } from '../../preview/server/fotogravos.mjs';

describe('Fotógrafos Indígenas — busca e vínculo de administradores sem limite de 100 contas', () => {
  it('retorna todas as contas ativas (> 100) e aceita @usuário ou e-mail ao designar gestor', () => {
    const accounts = [
      { id: 'u-admin', name: 'Admin Principal', username: 'admin_etnias', email: 'admin@etnias.site', role: 'admin', status: 'active' }
    ];
    for (let i = 1; i <= 140; i++) {
      accounts.push({
        id: `u-${i}`,
        name: `Usuário ${String(i).padStart(3, '0')}`,
        username: `user_${i}`,
        email: `user_${i}@etnias.site`,
        role: 'user',
        status: 'active'
      });
    }
    const state = { accounts, posts: [], notifications: [] };
    const admin = accounts[0];

    const view = fotogravosView(state, admin);
    assert.ok(view.admin.candidates.length > 100, `Esperado > 100 candidatos, veio ${view.admin.candidates.length}`);
    assert.ok(view.admin.candidates.some(c => c.username === 'user_135'));

    // Designar por @usuário
    const res1 = fotogravosAction(state, admin, { action: 'fotogravos_admin_set_managers', userId: '@user_135' });
    assert.ok(res1.fotogravos.admin.managers.some(m => m.id === 'u-135'));

    // Designar por e-mail
    const res2 = fotogravosAction(state, admin, { action: 'fotogravos_admin_set_managers', userId: 'user_140@etnias.site' });
    assert.ok(res2.fotogravos.admin.managers.some(m => m.id === 'u-140'));
  });
});
