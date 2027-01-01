import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { liveAction, attachRecordings } from '../../preview/server/live.mjs';

const env = { OPY_LIVE_URL: 'http://live:8889' };
const ana = { id: 'a0000000-0000-4000-8000-000000000021', name: 'Ana' };

test('live: encerrar com discard=true remove a publicação imediatamente e apaga gravação órfã do disco', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-live-nosave-'));
  const s = { posts: [], follows: {} };
  const started = liveAction(s, ana, { action: 'live_start', text: 'Ao vivo agora' }, env, 1000);
  assert.equal(s.posts.length, 1);

  const recPath = join(dir, started.postId);
  await mkdir(recPath);
  await writeFile(join(recPath, 'segment.mp4'), 'video-bytes');

  const stopped = liveAction(s, ana, { action: 'live_stop', postId: started.postId, discard: true }, env, 2000);
  assert.equal(stopped.discarded, true);
  assert.equal(s.posts.length, 0, 'live encerrada com discard não fica salva no feed');
  assert.ok(s.expiredLiveRecordings.includes(started.postId), 'id entra na fila de limpeza em disco');

  const store = { readState: async () => ({ data: s }), transact: async fn => { fn(s); return { data: s }; } };
  await attachRecordings(store, { ...env, OPY_LIVE_RECORDINGS_DIR: dir }, 2500);
  await assert.rejects(() => access(recPath), 'pasta de gravação da live descartada foi apagada do disco');

  // Mesmo se o MediaMTX gravar tardiamente um arquivo órfão após a fila zerar, a próxima limpeza apaga do disco.
  await mkdir(recPath);
  await writeFile(join(recPath, 'late.mp4'), 'late-bytes');
  await attachRecordings(store, { ...env, OPY_LIVE_RECORDINGS_DIR: dir }, 5000);
  await assert.rejects(() => access(recPath), 'gravação órfã tardia também é removida para não encher o servidor');
});
