import test from 'node:test';
import assert from 'node:assert/strict';
import { boostAction } from '../../preview/server/impulsos.mjs';

test('impulsionamento: aceita post público sem audience explícito e devolve postId no create/cancel', () => {
  const now = 1_760_000_000_000;
  const u1 = { id: 'u-1', name: 'Ayla', verified: true };
  const state = {
    accounts: [u1],
    posts: [
      { id: 'p-legado', authorId: u1.id, text: 'Post antigo sem audience', createdAt: now - 1000 },
      { id: 'p-amigos', authorId: u1.id, audience: 'friends', text: 'Só amizades', createdAt: now - 500 }
    ],
    boosts: []
  };

  assert.throws(
    () => boostAction(state, u1, u1, { action: 'boost_create', postId: 'p-amigos', mode: 'cocar' }, {}, now),
    /Só publicações públicas/
  );

  const created = boostAction(state, u1, u1, { action: 'boost_create', postId: 'p-legado', mode: 'cocar', duracaoHoras: 32 }, {}, now);
  assert.equal(created.postId, 'p-legado');
  assert.equal(state.boosts.length, 1);
  assert.equal(state.boosts[0].status, 'ativo');

  const cancelled = boostAction(state, u1, u1, { action: 'boost_cancel', boostId: state.boosts[0].id }, {}, now + 1000);
  assert.equal(cancelled.postId, 'p-legado');
  assert.equal(state.boosts[0].status, 'encerrado');
});
