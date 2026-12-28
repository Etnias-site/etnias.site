// Repost e publicação original: o que o repost mostra quando a original sai, pelos seis caminhos que a retiram.
// Servidor real com o motor SQLite, como em produção.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './helpers-server.mjs';
import { ensureCommunities } from '../../preview/server/communities.mjs';
import { retirarPublicacao } from '../../preview/server/post-media.mjs';

const SENHA = 'Senha-de-teste-2026', AVISO = 'Publicação removida', COMUNIDADE = 'avaliacao-casa-opy';
const PNG = { name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6UVsAAAAASUVORK5CYII=' };
const VIDEO = 'aaaaaaaa-1111-4111-8111-111111111111', MOMENTO = 'bbbbbbbb-1111-4111-8111-111111111111';
const env = { OPY_STORAGE_ENGINE: 'sqlite' };

async function montar(t) {
  let s = await startServer({ env });
  const ck = {}, id = {};
  for (const n of ['chefe', 'dona', 'rep', 'rep2', 'leitor']) ck[n] = (await s.api({ action: 'register', acceptTerms: true, username: n, name: n, password: SENHA, contact: `${n}@exemplo.com` })).cookie;
  const seed = JSON.parse(await s.file()); await s.stop();
  for (const a of seed.accounts) id[a.username] = a.id;
  ensureCommunities(seed).find(c => c.id === COMUNIDADE).admins = [`id:${id.chefe}`];
  seed.posts.push({ id: MOMENTO, authorId: id.dona, author: 'dona', text: 'momento', origin: 'preview', audience: 'public', createdAt: Date.now(), media: { id: VIDEO, kind: 'video', name: 'v.mp4' }, reactions: {}, comments: [], saves: [], shares: 0 });
  s = await startServer({ env: { ...env, OPY_ADMIN_IDS: id.chefe }, seed }); t.after(() => s.stop());
  writeFileSync(join(s.dir, `media-${VIDEO}.bin`), 'video'); writeFileSync(join(s.dir, `media-${VIDEO}.type`), 'video/mp4');
  const faz = async (quem, body) => { const r = await s.api(body, { cookie: ck[quem] }); assert.equal(r.status, 200, `${quem} ${body.action}: ${JSON.stringify(r.data).slice(0, 160)}`); return r; };
  const feed = async quem => (await s.api(undefined, { cookie: ck[quem] })).data.posts;
  const de = async (quem, texto) => (await feed(quem)).find(p => p.text === texto);
  return {
    s, ck, faz, de,
    // Publica com fotos e devolve o id da publicação e os dos arquivos.
    publicar: async (text, extra = {}, n = 1) => { await faz('dona', { action: 'publish', text, audience: 'public', photos: Array(n).fill(PNG), ...extra }); const p = (await gravadas(s)).find(x => x.text === text); return { id: p.id, midia: (p.photos || [p.media]).map(m => m.id) }; },
    abre: async (quem, mid) => (await fetch(`${s.base}/api/media?id=${mid}`, { headers: { cookie: ck[quem] } })).status,
    noDisco: mid => existsSync(join(s.dir, `media-${mid}.bin`))
  };
}
const gravadas = async s => JSON.parse(await s.file()).posts;
const soAviso = (r, texto) => {
  assert.equal(r.author, AVISO); assert.equal(r.removed, true); assert.equal(r.text, ''); assert.equal(r.authorKey, '');
  assert.ok(!r.media && !r.file && !r.audio && !r.image && !r.images?.length && !r.photos && !r.location && !r.avatar, 'sem anexos');
  assert.ok(!JSON.stringify(r).includes(texto), 'sem o texto da original');
};

const CAMINHOS = {
  'quem publicou': ['dona', id => ({ action: 'delete', postId: id })],
  'a equipe, no feed': ['chefe', id => ({ action: 'delete', postId: id, reason: 'teste' })],
  'a administração': ['chefe', id => ({ action: 'admin_remove_post', postId: id, reason: 'teste' })],
  'a moderação da comunidade': ['chefe', id => ({ action: 'community_moderate_post', communityId: COMUNIDADE, postId: id }), true],
  'a recusa na comunidade': ['chefe', id => ({ action: 'community_post_reject', communityId: COMUNIDADE, postId: id }), true],
  'a gestão das comunidades': ['chefe', id => ({ action: 'opy_comm_post_remove', postId: id, reason: 'teste' }), true],
  'a gestão de Momentos': ['chefe', id => ({ action: 'admin_momentos_moderate', postId: id, decision: 'remove', reason: 'teste' })]
};

test('repost: quando a original sai, fica o aviso e o comentário de quem repostou', async t => {
  const { s, faz, de, publicar, abre, noDisco } = await montar(t);
  await faz('dona', { action: 'community_join', communityId: COMUNIDADE });
  for (const [nome, [quem, acao, naComunidade]] of Object.entries(CAMINHOS)) await t.test(nome, async () => {
    const texto = `original ${nome}`, nota = `nota ${nome}`;
    const o = nome.endsWith('Momentos') ? { id: MOMENTO, midia: [VIDEO] } : await publicar(texto, naComunidade ? { communityId: COMUNIDADE } : {}, 2);
    await faz('rep', { action: 'repost', postId: o.id, text: nota });
    const antes = (await de('leitor', nota)).repostOf; // controlo: a cópia e os arquivos estavam lá
    assert.equal(antes.author, 'dona'); assert.ok(antes.text); for (const m of o.midia) assert.equal(await abre('leitor', m), 200);
    await faz(quem, acao(o.id));
    const depois = await de('leitor', nota); assert.ok(depois, 'o repost continua no feed');
    soAviso(depois.repostOf, texto);
    for (const m of o.midia) { assert.equal(await abre('leitor', m), 404); assert.equal(noDisco(m), false, 'o arquivo saiu do disco'); }
    const no = (await gravadas(s)).find(p => p.text === nota); soAviso(no.repostOf, texto);
  });
});

test('repost: dois reposts e um repost de repost mudam juntos; apagar um repost não mexe no resto', async t => {
  const { faz, de, publicar, abre } = await montar(t);
  const o = await publicar('foto partilhada'), outra = await publicar('outra foto');
  await faz('rep', { action: 'repost', postId: o.id, text: 'primeiro' });
  await faz('rep2', { action: 'repost', postId: o.id, text: 'segundo' });
  await faz('leitor', { action: 'repost', postId: (await de('leitor', 'primeiro')).id, text: 'repost de repost' });
  await faz('rep2', { action: 'repost', postId: outra.id, text: 'da outra' });
  await faz('rep2', { action: 'delete', postId: (await de('rep2', 'segundo')).id });
  for (const n of ['primeiro', 'repost de repost']) assert.equal((await de('leitor', n)).repostOf.text, 'foto partilhada');
  assert.equal(await abre('leitor', o.midia[0]), 200);
  await faz('dona', { action: 'delete', postId: o.id });
  for (const n of ['primeiro', 'repost de repost']) soAviso((await de('leitor', n)).repostOf, 'foto partilhada');
  assert.equal(await abre('leitor', o.midia[0]), 404);
  assert.equal((await de('leitor', 'da outra')).repostOf.text, 'outra foto'); assert.equal(await abre('leitor', outra.midia[0]), 200);
});

test('repost: com a conta da original desativada aparece o aviso, e tudo volta quando ela entra', async t => {
  const { s, ck, faz, de, publicar, abre, noDisco } = await montar(t);
  const o = await publicar('de quem saiu'), fica = await publicar('do mesmo autor, sem repost');
  await faz('rep', { action: 'repost', postId: o.id, text: 'guardei' });
  await faz('dona', { action: 'account_deactivate', password: SENHA });
  for (const quem of ['leitor', 'rep']) { soAviso((await de(quem, 'guardei')).repostOf, 'de quem saiu'); assert.equal(await abre(quem, o.midia[0]), 404); }
  assert.equal((await de('chefe', 'guardei')).repostOf.text, 'de quem saiu', 'a equipe continua a ver'); assert.equal(await abre('chefe', o.midia[0]), 200);
  assert.equal((await gravadas(s)).find(p => p.text === 'guardei').repostOf.text, 'de quem saiu', 'nada foi apagado'); assert.ok(noDisco(o.midia[0]) && noDisco(fica.midia[0]));
  ck.dona = (await faz('dona', { action: 'login', username: 'dona', password: SENHA })).cookie;
  assert.equal((await de('leitor', 'guardei')).repostOf.text, 'de quem saiu'); assert.equal(await abre('leitor', o.midia[0]), 200);
});

test('repost: na tela, o aviso é texto e o nome de quem publicou continua a abrir o perfil', () => {
  const fonte = readFileSync('preview/preview.js', 'utf8').replace(/\r\n/g, '\n'), i = fonte.indexOf('if(post.repostOf){'), trecho = fonte.slice(i, fonte.indexOf('\n }', i) + 3);
  const desenha = repostOf => {
    const feitos = [], abertos = [], nada = { append() {} };
    vm.runInNewContext(trecho, { post: { repostOf }, card: nada, date: String, appendPostBody() {}, openProfile: chave => abertos.push(chave), make: (tag, text) => { const el = { tag, text, append() {} }; feitos.push(el); return el; } });
    const nome = feitos.find(e => e.text?.includes(repostOf.author)); nome.onclick?.();
    return { tag: nome.tag, abertos };
  };
  assert.deepEqual(desenha({ id: '1', author: 'Ana', authorKey: 'id:1', createdAt: 1 }), { tag: 'button', abertos: ['id:1'] });
  assert.deepEqual(desenha({ id: '1', author: AVISO, authorKey: '', createdAt: 1, removed: true }), { tag: 'span', abertos: [] });
});

test('repost: retirar a publicação não apaga a foto que um registro do Guardião ainda usa', async t => {
  const { faz, publicar, abre, noDisco, s, ck } = await montar(t);
  await faz('chefe', { action: 'guardiao_ponto_create', nome: 'Ponto de teste', categoria: 'outro', descricao: 'registro com foto', latitude: -15.8, longitude: -47.9, images: [PNG], publishNow: true });
  const post = (await gravadas(s)).find(p => p.guardiaoOrigin), foto = post.media.id;
  await faz('rep', { action: 'repost', postId: post.id, text: 'do guardião' });
  await faz('chefe', { action: 'delete', postId: post.id });
  assert.ok(noDisco(foto), 'o ponto continua a usar a foto');
  assert.equal(await abre('chefe', foto), 200);
});

test('repost: fica no servidor o arquivo que um story, uma mensagem ou um registro do Guardião ainda usa', () => {
  const original = { id: 'o', media: { id: 'story' }, photos: ['story', 'mensagem', 'ponto', 'denuncia', 'especie', 'livre'].map(id => ({ id })), audio: { id: 'trilha' } };
  const state = { posts: [original, { id: 'r', repostOf: { ...original } }], stories: [{ media: { id: 'story' } }], dms: [{ text: 'oi' }, { media: { id: 'mensagem' } }], guardiao: { pontos: [{ imageIds: ['ponto'] }], trilhas: [{ audioId: 'trilha' }], denuncias: [{ videoId: 'denuncia' }] }, biomas: { especies: [{}, { videoId: 'especie' }] } };
  assert.deepEqual(retirarPublicacao(state, original), ['livre']);
});
