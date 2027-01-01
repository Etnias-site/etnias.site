import test from 'node:test';
import assert from 'node:assert/strict';
import { profileCompleteness, assertProfileCompleteForAction, profileGateEnabled } from '../../preview/server/profile-gate.mjs';

const prodEnv = { OPY_PROFILE_GATE: '1' };

test('profile-gate: calcula percentual corretamente e exige foto + apresentação + >= 80%', () => {
  const empty = { id: 'u1', name: 'Ayla' };
  const c0 = profileCompleteness(empty);
  assert.equal(c0.percent, 15);
  assert.equal(c0.complete, false);
  assert.equal(c0.hasAvatar, false);
  assert.equal(c0.hasBio, false);

  // Sem foto (mesmo com nome + bio + povo + cidade = 75%): bloqueado.
  const noPhoto = { id: 'u1', name: 'Ayla', bio: 'Comunicadora indígena da Amazônia.', belonging: 'indigena', location: { city: 'Manaus', uf: 'AM' } };
  const cNoPhoto = profileCompleteness(noPhoto);
  assert.equal(cNoPhoto.percent, 75);
  assert.equal(cNoPhoto.complete, false);

  // Com foto + bio + nome + cidade (15 + 25 + 25 + 15 = 80%): liberado!
  const ok80 = { id: 'u1', name: 'Ayla', avatarId: 'a0000000-0000-4000-8000-000000000001', bio: 'Comunicadora indígena da Amazônia.', location: { city: 'Manaus', uf: 'AM' } };
  const c80 = profileCompleteness(ok80);
  assert.equal(c80.percent, 80);
  assert.equal(c80.complete, true);

  // Com foto + bio + nome + povo (15 + 25 + 25 + 20 = 85%): liberado!
  const ok85 = { id: 'u1', name: 'Ayla', avatarUrl: '/foto.jpg', bio: 'Comunicadora indígena da Amazônia.', povo: 'Tikuna' };
  assert.equal(profileCompleteness(ok85).percent, 85);
  assert.equal(profileCompleteness(ok85).complete, true);
});

test('profile-gate: bloqueia postagem, página, blog, impulsionamento e plano quando incompleto', () => {
  const incomplete = { id: 'u2', name: 'Tainá' };
  for (const action of ['publish', 'page_create', 'blog_create', 'blog_post_create', 'boost_create', 'plan_request', 'plan_buy_wallet']) {
    assert.throws(
      () => assertProfileCompleteForAction(incomplete, action, prodEnv),
      err => err.status === 403 && err.code === 'PROFILE_INCOMPLETE',
      `deve bloquear ${action}`
    );
  }
  // Ações de edição de perfil nunca são bloqueadas.
  assert.doesNotThrow(() => assertProfileCompleteForAction(incomplete, 'profile_update', prodEnv));
  assert.doesNotThrow(() => assertProfileCompleteForAction(incomplete, 'profile_media', prodEnv));

  // Admin fica isento.
  const admin = { id: 'u3', name: 'Gestor', role: 'admin' };
  assert.doesNotThrow(() => assertProfileCompleteForAction(admin, 'publish', prodEnv));

  // Conta completa (>= 80% + foto + bio) liberada para todas as ações.
  const complete = { id: 'u2', name: 'Tainá', avatarUrl: '/a.jpg', bio: 'Artista e educadora comunitária.', belonging: 'indigena' };
  for (const action of ['publish', 'page_create', 'blog_create', 'boost_create', 'plan_request']) {
    assert.doesNotThrow(() => assertProfileCompleteForAction(complete, action, prodEnv));
  }
});

test('profile-gate: ativo automaticamente em produção e desativável via OPY_PROFILE_GATE=0', () => {
  assert.equal(profileGateEnabled({ NODE_ENV: 'production' }), true);
  assert.equal(profileGateEnabled({ OPY_BEHIND_PROXY: '1' }), true);
  assert.equal(profileGateEnabled({ NODE_ENV: 'production', OPY_PROFILE_GATE: '0' }), false);
  assert.equal(profileGateEnabled({}), false);
});
