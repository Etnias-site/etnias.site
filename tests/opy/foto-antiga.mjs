// Foto de perfil e capa trazidas do Etnias antigo: trocar ou apagar vale em todas as telas, e a antiga não volta.
// Servidor real com o motor SQLite, como em produção; quem olha é sempre outra pessoa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers-server.mjs';

const SENHA = 'Senha-de-teste-2026', env = { OPY_STORAGE_ENGINE: 'sqlite' };
const PNG = { name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6UVsAAAAASUVORK5CYII=' };
const FOTO = '/legado/upload/photos/ana.jpg', CAPA = '/legado/upload/photos/ana-capa.jpg', FOTO_BETO = '/legado/upload/photos/beto.jpg';
const NOVA = /^\/api\/media\?id=[0-9a-f-]{36}/;

async function montar(t, campos = {}) {
  let s = await startServer({ env });
  const ck = {}, id = {};
  for (const n of ['ana', 'beto']) ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: n, password: SENHA, contact: `${n}@exemplo.com` })).cookie;
  const seed = JSON.parse(await s.file()); await s.stop();
  for (const a of seed.accounts) id[a.username] = a.id;
  Object.assign(seed.accounts.find(a => a.id === id.ana), { avatarUrl: FOTO, coverUrl: CAPA, ...campos });
  Object.assign(seed.accounts.find(a => a.id === id.beto), { avatarUrl: FOTO_BETO });
  // A importação liga publicações do arquivo público a contas; estas trazem a própria foto de arquivo.
  const [arquivo, semConta] = seed.posts.filter(p => /^\/assets\/archive\/avatar-/.test(p.avatar || '')); Object.assign(arquivo, { authorId: id.ana, author: 'ana' });
  s = await startServer({ env, seed }); t.after(() => s.stop());
  const faz = async (quem, body) => { const r = await s.api(body, { cookie: ck[quem] }); assert.equal(r.status, 200, `${quem} ${body.action}: ${JSON.stringify(r.data).slice(0, 160)}`); return r.data; };
  await faz('ana', { action: 'follow', authorKey: `id:${id.beto}` }); await faz('beto', { action: 'follow', authorKey: `id:${id.ana}` });
  await faz('ana', { action: 'publish', text: 'publicação da ana', audience: 'public' });
  const daAna = async quem => (await s.api(undefined, { cookie: ck[quem] })).data.posts.find(p => p.text === 'publicação da ana');
  await faz('ana', { action: 'comment', postId: (await daAna('ana')).id, text: 'comentário da ana' });
  await faz('ana', { action: 'dm', toKey: `id:${id.beto}`, text: 'mensagem da ana' });
  // O que o Beto vê da Ana em cada tela.
  const vistas = async () => {
    const perfil = (await s.get(`/api/community?view=profile&key=id:${id.ana}`, { cookie: ck.beto })).data, post = await daAna('beto');
    const chat = (await s.get('/api/community?view=chat', { cookie: ck.beto })).data;
    return { foto: { perfil: perfil.person.avatar, feed: post.avatar, comentário: post.comments[0].avatar, conversa: chat.conversations[0].avatar }, capa: perfil.person.cover, tudo: JSON.stringify([perfil, post, chat]) };
  };
  const fotoEm = async post => (await s.api(undefined, { cookie: ck.beto })).data.posts.find(p => p.id === post.id)?.avatar;
  return { faz, vistas, feed: async () => (await s.api(undefined, { cookie: ck.beto })).data, arquivoId: arquivo.id, arquivo: () => fotoEm(arquivo), semConta: async () => [await fotoEm(semConta), semConta.avatar], galeria: async () => (await s.api(undefined, { cookie: ck.ana })).data.me.photos, conta: async n => JSON.parse(await s.file()).accounts.find(a => a.id === id[n]) };
}
const iguais = (foto, valor) => { for (const [tela, v] of Object.entries(foto)) assert.ok(valor instanceof RegExp ? valor.test(v) : v === valor, `${tela}: ${v || '(nada)'}`); };
const semAntiga = v => assert.ok(!v.tudo.includes(FOTO), 'a foto antiga não aparece em lado nenhum');

test('foto antiga: trocar a foto de perfil vale em todas as telas, e apagar a nova não traz a antiga', async t => {
  const { faz, vistas, conta } = await montar(t);
  iguais((await vistas()).foto, FOTO);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: PNG });
  let v = await vistas(); iguais(v.foto, NOVA); semAntiga(v); assert.equal(v.capa, CAPA, 'a capa não muda com a foto');
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: null });
  v = await vistas(); iguais(v.foto, ''); semAntiga(v);
  assert.equal((await conta('ana')).avatarUrl, undefined, 'e sai da base'); assert.equal((await conta('ana')).coverUrl, CAPA);
  assert.equal((await conta('beto')).avatarUrl, FOTO_BETO, 'a foto das outras contas fica');
});

test('foto antiga: trocar a capa vale no perfil, e apagar a nova não traz a antiga', async t => {
  const { faz, vistas } = await montar(t);
  assert.equal((await vistas()).capa, CAPA);
  await faz('ana', { action: 'profile_media', kind: 'cover', media: PNG });
  let v = await vistas(); assert.match(v.capa, NOVA); assert.ok(!v.tudo.includes(CAPA)); iguais(v.foto, FOTO);
  await faz('ana', { action: 'profile_media', kind: 'cover', media: null });
  v = await vistas(); assert.equal(v.capa, ''); assert.ok(!v.tudo.includes(CAPA));
});

test('foto antiga: quem só tem a foto e a capa antigas consegue apagá-las', async t => {
  const { faz, vistas } = await montar(t);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: null }); await faz('ana', { action: 'profile_media', kind: 'cover', media: null });
  const v = await vistas(); iguais(v.foto, ''); assert.equal(v.capa, ''); semAntiga(v); assert.ok(!v.tudo.includes(CAPA));
});

test('foto antiga: na galeria, escolher outra como principal e apagá-la', async t => {
  const { faz, vistas, galeria } = await montar(t);
  for (let i = 0; i < 2; i++) await faz('ana', { action: 'profile_photo_add', media: PNG });
  iguais((await vistas()).foto, FOTO);
  const nova = (await galeria()).find(p => !p.primary);
  await faz('ana', { action: 'profile_photo_set_primary', photoId: nova.id });
  let v = await vistas(); iguais(v.foto, new RegExp(nova.id)); semAntiga(v);
  // Apagar a principal passa à seguinte da galeria; apagar todas deixa a pessoa sem foto.
  await faz('ana', { action: 'profile_photo_remove', photoId: nova.id });
  const resta = await galeria(); assert.equal(resta.length, 1); v = await vistas(); iguais(v.foto, new RegExp(resta[0].id)); semAntiga(v);
  await faz('ana', { action: 'profile_photo_remove', photoId: resta[0].id });
  v = await vistas(); iguais(v.foto, ''); semAntiga(v);
});

test('foto antiga: numa conta que já ficou com as duas, apagar a nova não traz a antiga', async t => {
  const { faz, vistas } = await montar(t, { avatarId: '99999999-1111-4111-8111-111111111111' });
  await faz('ana', { action: 'profile_photo_remove', photoId: '99999999-1111-4111-8111-111111111111' });
  const v = await vistas(); iguais(v.foto, ''); semAntiga(v);
});

test('foto antiga: as publicações de arquivo ligadas a uma conta seguem a foto da conta', async t => {
  const { faz, arquivo, semConta } = await montar(t);
  assert.equal(await arquivo(), FOTO);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: PNG }); assert.match(await arquivo(), NOVA);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: null }); assert.equal(await arquivo(), '');
  const [vista, original] = await semConta(); assert.equal(vista, original, 'sem conta, fica a foto de arquivo');
});

test('foto antiga: o repost de arquivo e o placar do Tupan seguem a foto da conta', async t => {
  const { faz, conta, arquivoId, feed } = await montar(t);
  const ana = await conta('ana');
  await faz('beto', { action: 'repost', postId: arquivoId, text: 'repost' });
  await faz('ana', { action: 'tupan_announce', manualShare: true, text: 'placar', scoreboard: { left: { userId: ana.id }, right: {} } });
  const copias = async () => {
    const { posts } = await feed();
    return [posts.find(p => p.repostOf?.id === arquivoId).repostOf.avatar, posts.find(p => p.tupanScoreboard).tupanScoreboard.left.avatar].map(v => v || '');
  };
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: PNG }); for (const v of await copias()) assert.match(v, NOVA);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: null }); assert.deepEqual(await copias(), ['', '']);
  await faz('ana', { action: 'profile_media', kind: 'avatar', media: PNG }); await faz('ana', { action: 'account_deactivate', password: SENHA });
  assert.deepEqual(await copias(), ['', ''], 'conta desativada não mostra foto nas cópias');
});
