import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { liveAction, settleLives, attachRecordings } from '../../preview/server/live.mjs';

const env = { OPY_LIVE_URL: 'http://live:8889' };
const ana = { id: 'a0000000-0000-4000-8000-000000000011', name: 'Ana' };
const beto = { id: 'a0000000-0000-4000-8000-000000000012', name: 'Beto' };

test('live: grava motivo (purpose) no texto e mantém live ativa intacta durante limpeza', () => {
  const s = { posts: [], follows: {} };
  const started = liveAction(s, ana, { action: 'live_start', purpose: 'teste', text: 'Testando áudio' }, env, 1000);
  const post = s.posts.find(p => p.id === started.postId);
  assert.equal(post.text, '[Teste] Testando áudio');
  assert.equal(post.live.purpose, 'teste');

  // Live ativa nunca é apagada pela limpeza de expiradas.
  settleLives(s, 1000 + 20 * 60 * 1000);
  assert.equal(s.posts.length, 1);
});

test('live: remove automaticamente lives encerradas e apaga gravação em disco após retenção', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-live-ret-'));
  const s = { posts: [], follows: {} };
  const rTeste = liveAction(s, ana, { action: 'live_start', purpose: 'teste', text: '' }, env, 1000);
  const rNormal = liveAction(s, beto, { action: 'live_start', purpose: 'conversa', text: 'Roda' }, env, 1000);
  assert.equal(s.posts.find(p => p.id === rTeste.postId).text, '[Teste]');
  assert.equal(s.posts.find(p => p.id === rNormal.postId).text, '[Conversa] Roda');

  liveAction(s, ana, { action: 'live_stop', postId: rTeste.postId }, env, 2000);
  liveAction(s, beto, { action: 'live_stop', postId: rNormal.postId }, env, 2000);

  await mkdir(join(dir, rTeste.postId));
  await writeFile(join(dir, rTeste.postId, 'clip.mp4'), 'video');
  await mkdir(join(dir, rNormal.postId));
  await writeFile(join(dir, rNormal.postId, 'clip.mp4'), 'video');

  const store = { readState: async () => ({ data: s }), transact: async fn => { fn(s); return { data: s }; } };
  const recEnv = { ...env, OPY_LIVE_RECORDINGS_DIR: dir };

  // Aos 4 minutos: a live de teste (3 min) já expira e some com a pasta; a normal (10 min) ainda fica.
  await attachRecordings(store, recEnv, 2000 + 4 * 60 * 1000);
  assert.equal(s.posts.some(p => p.id === rTeste.postId), false, 'live de teste expira após 3 min');
  assert.equal(s.posts.some(p => p.id === rNormal.postId), true, 'live normal ainda visível aos 4 min');
  await assert.rejects(() => access(join(dir, rTeste.postId)), 'pasta da gravação de teste foi apagada');

  // Aos 11 minutos: a live normal também expira e a gravação em disco é removida.
  await attachRecordings(store, recEnv, 2000 + 11 * 60 * 1000);
  assert.equal(s.posts.some(p => p.id === rNormal.postId), false, 'live normal expira após 10 min');
  await assert.rejects(() => access(join(dir, rNormal.postId)), 'pasta da gravação normal foi apagada');
});
