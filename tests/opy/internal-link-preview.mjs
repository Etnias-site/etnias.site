import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'etnias-link-preview-'));
process.env.OPY_LOCAL_DATA_DIR = tmpDir;
process.env.OPY_STORAGE_ENGINE = 'json';

const state = {
  accounts: [],
  posts: [],
  communities: [
    {
      id: 'casa-opy',
      name: 'Avaliação da Casa Opy',
      description: 'Espaço coletivo de testes e avaliação da comunidade.',
      visibility: 'public',
      status: 'aprovada',
      avatarId: 'media-comm-av'
    }
  ],
  pages: [
    {
      id: 'devem-pastel',
      name: 'Devem pastel',
      description: 'Pastéis artesanais da comunidade.',
      status: 'aprovada',
      coverId: 'media-page-cover'
    }
  ],
  events: [],
  market: []
};
fs.writeFileSync(path.join(tmpDir, 'community.json'), JSON.stringify(state));

const { linkPreview, _test } = await import('../../preview/server/link-preview.mjs');

test('linkPreview resolve páginas e comunidades internas do Etnias sem cair no banner de /entrar/', async () => {
  _test.cache.clear();
  const pg = await linkPreview('u1', 'https://etnias.site/paginas/?p=devem-pastel');
  assert.ok(pg, 'Página interna deve gerar prévia');
  assert.equal(pg.title, 'Devem pastel');
  assert.match(pg.description, /Pastéis artesanais/i);
  assert.equal(pg.image, '/api/media?id=media-page-cover');

  const cm = await linkPreview('u1', 'https://etnias.site/grupos/?c=casa-opy');
  assert.ok(cm, 'Comunidade interna deve gerar prévia');
  assert.equal(cm.title, 'Avaliação da Casa Opy');
  assert.match(cm.description, /Espaço coletivo/i);
  assert.equal(cm.image, '/api/media?id=media-comm-av');

  const blocked = await linkPreview('u1', 'http://127.0.0.1/nao-existe');
  assert.equal(blocked, null, 'Rotas desconhecidas em loopback seguem bloqueadas contra SSRF');
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
