import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProfileCompleteForAction, profileGateNotification } from '../../preview/server/profile-gate.mjs';

const prodEnv = { OPY_PROFILE_GATE: '1' };

test('profile-gate-notify: gera notificação no Maracá enquanto perfil está incompleto e some ao completar', () => {
  const incomplete = { id: 'u1', name: 'Ayla' };
  const notif = profileGateNotification(incomplete, prodEnv, 5000);
  assert.ok(notif, 'deve gerar notificação para perfil incompleto');
  assert.equal(notif.href, '/conta/');
  assert.match(notif.text, /15%/);
  assert.match(notif.preview, /Foto de perfil/);

  // Quando completa 80% + foto + apresentação, a notificação desaparece.
  const complete = { id: 'u1', name: 'Ayla', avatarUrl: '/foto.jpg', bio: 'Comunicadora indígena.', location: { city: 'Manaus', uf: 'AM' } };
  assert.equal(profileGateNotification(complete, prodEnv, 5000), null);

  // Admin não recebe notificação de bloqueio.
  assert.equal(profileGateNotification({ id: 'u2', name: 'Gestor', role: 'admin' }, prodEnv, 5000), null);

  // Fora de produção sem flag, não injeta notificação.
  assert.equal(profileGateNotification(incomplete, {}, 5000), null);
});

test('profile-gate-notify: erro 403 inclui extra.code=PROFILE_INCOMPLETE e profileCompleteness para o modal', () => {
  const incomplete = { id: 'u3', name: 'Cauã' };
  let caught = null;
  try {
    assertProfileCompleteForAction(incomplete, 'publish', prodEnv);
  } catch (err) {
    caught = err;
  }
  assert.ok(caught);
  assert.equal(caught.status, 403);
  assert.equal(caught.extra?.code, 'PROFILE_INCOMPLETE');
  assert.equal(caught.extra?.profileCompleteness?.percent, 15);
  assert.equal(caught.extra?.action, 'publish');
});
