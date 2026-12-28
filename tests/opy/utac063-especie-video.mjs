// Espécies do BIOMAS: o vídeo do registro é sempre o que a própria conta enviou.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './helpers-server.mjs';

test('espécie: o vídeo do registro é o enviado pela própria conta', async t => {
  const s = await startServer({ env: { OPY_STORAGE_ENGINE: 'sqlite' } }); t.after(() => s.stop());
  const ck = {}, id = {}, le = async () => JSON.parse(await s.file());
  for (const n of ['ana', 'caio']) ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: n, password: 'Senha-de-teste-2026', contact: `${n}@exemplo.com` })).cookie;
  for (const a of (await le()).accounts) id[a.username] = a.id;
  await s.get('/api/community?view=guardiao', { cookie: ck.caio }); // inicia o módulo, como em produção
  await mkdir(join(s.dir, 'video-jobs'), { recursive: true });
  const envia = async quem => { const mediaId = randomUUID(); await writeFile(join(s.dir, 'video-jobs', `${mediaId}.json`), JSON.stringify({ mediaId, userId: id[quem], kind: 'video', status: 'ready', name: 'video.mp4' })); return mediaId; };
  const cria = campos => s.api({ action: 'biomas_especie_create', nomePopular: 'Arara', ...campos }, { cookie: ck.caio });
  const guardado = async campos => { const r = await cria(campos); assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 160)); return (await le()).biomas.especies.find(e => e.id === r.data.especie.id).videoId; };
  const meu = await envia('caio');
  assert.equal(await guardado({ uploadedVideoId: meu }), meu);
  assert.equal(await guardado({ uploadedVideoId: meu, videoId: randomUUID() }), meu);
  assert.equal(await guardado({ videoId: randomUUID() }), '');
  assert.equal(await guardado({}), '');
  assert.equal((await cria({ uploadedVideoId: await envia('ana') })).status, 404);
});
