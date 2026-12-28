// Favoritos do Conexão: o endereço da foto que o servidor manda é um dos que a tela aceita. Usa o avatarNode tal como está no preview.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startServer } from './helpers-server.mjs';

const PNG = { name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6UVsAAAAASUVORK5CYII=' };
const js = readFileSync(new URL('../../preview/preview.js', import.meta.url), 'utf8'), ini = js.indexOf('function avatarNode('), fim = js.indexOf('function friendLabel(');

test('favoritos do Conexão: quem tem foto aparece com a foto', async t => {
  assert.ok(ini > 0 && fim > ini, 'o avatarNode mudou de sítio');
  const avatarNode = new Function('make', 'defaultAvatar', 'mediaVariantUrl', `${js.slice(ini, fim)};return avatarNode;`)(() => ({ addEventListener() {} }), () => 'desenho padrão', u => u);
  const s = await startServer({ env: { OPY_STORAGE_ENGINE: 'sqlite' } }), ck = {}; t.after(() => s.stop());
  const faz = async (quem, body) => { const r = await s.api(body, { cookie: ck[quem] }); assert.equal(r.status, 200, `${quem} ${body?.action}: ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };
  for (const n of ['ana', 'beto']) ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: n, password: 'Senha-de-teste-2026', contact: `${n}@exemplo.com` })).cookie;
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: PNG }); const eu = (await faz('ana')).me;
  await faz('beto', { action: 'conexao_favorite', targetKey: `id:${eu.id}`, favorited: true });
  const [f] = (await s.get('/api/community?view=conexao', { cookie: ck.beto })).data.favorites;
  assert.equal(f.avatar, eu.avatar); assert.notEqual(avatarNode(f.name, f.avatar, 34), 'desenho padrão');
});
