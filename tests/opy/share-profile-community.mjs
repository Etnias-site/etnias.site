import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { publicProfile, publicCommunity } from '../../preview/server/share.mjs';

describe('Compartilhamento Open Graph — Perfil (/u/) e Comunidade (/c/)', () => {
  it('publicProfile retorna conta pública por username ou id e oculta suspensa ou restrita a amigos', () => {
    const state = {
      accounts: [
        { id: 'acc-1', name: 'Karuantanteneady', username: 'karuan', bio: 'Fundador do Etnias', privacy: { profile: 'public' } },
        { id: 'acc-2', name: 'Privado', username: 'privado', privacy: { profile: 'friends' } },
        { id: 'acc-3', name: 'Suspenso', username: 'suspenso', suspension: { until: Date.now() + 60000, reason: 'teste' } }
      ]
    };
    assert.equal(publicProfile(state, 'karuan')?.id, 'acc-1');
    assert.equal(publicProfile(state, 'KARUAN')?.id, 'acc-1');
    assert.equal(publicProfile(state, 'acc-1')?.id, 'acc-1');
    assert.equal(publicProfile(state, 'privado'), null);
    assert.equal(publicProfile(state, 'suspenso'), null);
  });

  it('publicCommunity retorna comunidade pública e bloqueia privada ou suspensa', () => {
    const state = {
      communities: [
        { id: 'comm-pub-1', name: 'Avaliação da Casa Opy', visibility: 'public' },
        { id: 'comm-priv-1', name: 'Privada', visibility: 'private' },
        { id: 'comm-susp-1', name: 'Suspensa', visibility: 'public', suspended: { reason: 'teste' } }
      ]
    };
    assert.equal(publicCommunity(state, 'comm-pub-1')?.name, 'Avaliação da Casa Opy');
    assert.equal(publicCommunity(state, 'comm-priv-1'), null);
    assert.equal(publicCommunity(state, 'comm-susp-1'), null);
  });
});
