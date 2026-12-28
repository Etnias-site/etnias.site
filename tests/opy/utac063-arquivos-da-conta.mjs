// Capas, fotos e imagens de artigo enviadas antes de o item existir: cada conta usa os arquivos que ela mesma enviou.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './helpers-server.mjs';

const media = { name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6UVsAAAAASUVORK5CYII=' };
const texto = 'Descrição de teste com texto suficiente.', dia = 864e5;

async function montar(t) {
  const s = await startServer({ env: { OPY_STORAGE_ENGINE: 'sqlite' } }); t.after(() => s.stop());
  const ck = {}, id = {}, le = async () => JSON.parse(await s.file()), pasta = join(s.dir, 'video-jobs');
  for (const n of ['ana', 'caio']) ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: n, password: 'Senha-de-teste-2026', contact: `${n}@exemplo.com` })).cookie;
  for (const a of (await le()).accounts) id[a.username] = a.id;
  const registros = async () => Promise.all((await readdir(pasta).catch(() => [])).filter(f => /^[a-f0-9-]{36}\.json$/.test(f)).map(async f => JSON.parse(await readFile(join(pasta, f), 'utf8'))));
  const faz = (quem, b) => s.api(b, { cookie: ck[quem] });
  // Devolve o identificador do arquivo que a conta acabou de enviar.
  const envia = async (quem, action, extra = {}) => {
    const antes = new Set((await registros()).map(r => r.mediaId)), r = await faz(quem, { action, media, ...extra }); assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 160));
    const [novo, ...mais] = (await registros()).filter(x => !antes.has(x.mediaId)); assert.ok(novo, 'o envio fica registrado'); assert.deepEqual([mais.length, novo.userId], [0, id[quem]]); return novo.mediaId;
  };
  return { s, id, le, faz, envia, esquece: m => rm(join(pasta, `${m}.json`)) };
}
const evento = c => ({ action: 'event_create', title: 'Encontro de teste', description: texto, category: 'Cultura', startsAt: Date.now() + dia, endsAt: Date.now() + 2 * dia, city: 'Manaus', ...c });
const comunidade = (name, c) => ({ action: 'community_create', name, category: 'Música & Artes', visibility: 'public', description: texto, ...c });
const blog = c => ({ action: 'blog_save', asDraft: true, title: 'Blog de teste', description: texto, categories: [], ...c });
const artigo = c => ({ action: 'blog_article_save', asDraft: true, title: 'Artigo de teste', categories: [], blocks: [], ...c });
const vaga = c => ({ action: 'job_create', title: 'Vaga de teste', company: 'Empresa', description: texto, city: 'Manaus', ...c });
const imagem = mediaId => ({ blocks: [{ type: 'paragraph', text: 'Um texto.' }, { type: 'image', mediaId }] });

test('evento, comunidade e vaga: só vale o arquivo enviado pela própria conta', async t => {
  const { le, faz, envia, esquece } = await montar(t), daAna = await envia('ana', 'event_cover');
  for (const alheio of [daAna, randomUUID()]) for (const b of [evento({ coverId: alheio }), comunidade('Roda um', { coverId: alheio }), comunidade('Roda dois', { avatarId: alheio }), comunidade('Roda três', { avatarId: [alheio] }), vaga({ logoMediaId: alheio })])
    assert.equal((await faz('caio', b)).status, 404, `${b.action} ${Object.keys(b).at(-1)}`);
  let e = await le(); assert.deepEqual([(e.events || []).length, (e.communities || []).filter(c => /^Roda/.test(c.name)).length, (e.jobs || []).length], [0, 0, 0]);
  const capa = await envia('caio', 'event_cover'), foto = await envia('caio', 'community_media', { kind: 'avatar' });
  for (const b of [evento({ coverId: capa }), comunidade('Roda minha', { avatarId: foto, coverId: capa }), evento({ title: 'Sem capa', coverId: '' }), comunidade('Roda sem foto', { avatarId: 'nao-e-uuid' })]) { const r = await faz('caio', b); assert.equal(r.status, 200, `${b.action}: ${JSON.stringify(r.data).slice(0, 160)}`); }
  e = await le(); const meu = e.events.find(x => x.title === 'Encontro de teste'), roda = e.communities.find(c => c.name === 'Roda minha');
  assert.equal(meu.coverId, capa); assert.deepEqual([roda.avatarId, roda.coverId], [foto, capa]);
  // Editar: o arquivo de outra conta não entra; o que o evento já tem continua a valer, mesmo sem registro.
  assert.equal((await faz('caio', { action: 'event_update', eventId: meu.id, coverId: daAna })).status, 404);
  await esquece(capa); assert.equal((await faz('caio', { action: 'event_update', eventId: meu.id, title: 'Encontro novo', coverId: capa })).status, 200);
  assert.deepEqual((await le()).events.filter(x => x.id === meu.id).map(x => [x.title, x.coverId]), [['Encontro novo', capa]]);
});

test('blog e artigos: só vale o arquivo enviado pela própria conta, e o que já está no artigo continua', async t => {
  const { id, le, faz, envia, esquece } = await montar(t), daAna = await envia('ana', 'blog_media_upload'), capaBlog = await envia('caio', 'blog_media_upload'), capa = await envia('caio', 'blog_media_upload'), foto = await envia('caio', 'blog_media_upload');
  assert.equal((await faz('caio', blog({ coverId: daAna }))).status, 404);
  assert.equal((await faz('caio', blog({ coverId: capaBlog }))).status, 200);
  await esquece(capaBlog); assert.equal((await faz('caio', blog({ title: 'Blog novo', coverId: capaBlog }))).status, 200); // o blog já a tem
  for (const b of [artigo({ coverId: daAna }), artigo(imagem(daAna)), artigo(imagem([daAna])), artigo(imagem(randomUUID()))]) assert.equal((await faz('caio', b)).status, 404);
  const r = await faz('caio', artigo({ coverId: capa, ...imagem(foto) })); assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 160));
  const meu = async () => { const e = await le(), k = Object.keys(e).find(n => Array.isArray(e[n]) && e[n].some(a => a?.ownerId === id.caio && a.blocks)); assert.ok(k, 'artigo gravado'); return e[k]; };
  const a = (await meu())[0]; assert.equal((await meu()).length, 1); assert.deepEqual([a.coverId, a.blocks.find(b => b.type === 'image').mediaId], [capa, foto]);
  await esquece(capa); await esquece(foto);
  assert.equal((await faz('caio', artigo({ articleId: a.id, title: 'Artigo novo', coverId: capa, ...imagem(foto) }))).status, 200);
  assert.equal((await meu())[0].title, 'Artigo novo');
  assert.equal((await faz('ana', blog({ coverId: capa }))).status, 404);
});
