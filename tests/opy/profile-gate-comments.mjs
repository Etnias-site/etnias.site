import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProfileCompleteForAction } from '../../preview/server/profile-gate.mjs';

const prodEnv = { OPY_PROFILE_GATE: '1' };

test('profile-gate-comments: bloqueia comentários em posts, stories, blogs, eventos e lives abaixo de 80%', () => {
  const incomplete = { id: 'u1', name: 'Ayla' };
  for (const action of ['comment', 'story_reply', 'blog_article_comment', 'event_comment', 'live_chat']) {
    assert.throws(
      () => assertProfileCompleteForAction(incomplete, action, prodEnv),
      err => err.status === 403 && err.extra?.code === 'PROFILE_INCOMPLETE',
      `deve bloquear ${action}`
    );
  }

  const complete = { id: 'u1', name: 'Ayla', avatarUrl: '/foto.jpg', bio: 'Comunicadora indígena da Amazônia.', location: { city: 'Manaus', uf: 'AM' } };
  for (const action of ['comment', 'story_reply', 'blog_article_comment', 'event_comment', 'live_chat']) {
    assert.doesNotThrow(() => assertProfileCompleteForAction(complete, action, prodEnv));
  }
});
