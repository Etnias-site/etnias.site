// Fotos de perfil na tela: a foto grande, a galeria (perfil alheio, próprio e Conexão) e os Favoritos do Conexão.
const test = require('node:test');
const assert = require('node:assert/strict');
const { montar, ate, espera } = require('./helpers-navegador.cjs');

const PNG = { name: 'foto.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6UVsAAAAASUVORK5CYII=' };
let m, fotos; test.before(async () => {
  m = await montar(); await m.conta('ana', 'beto', 'caio');
  for (let i = 0; i < 3; i++) await m.faz('ana', { action: 'profile_photo_add', media: PNG });
  fotos = (await m.faz('ana')).me.photos.map(p => p.url); assert.equal(fotos.length, 3);
}); test.after(() => m?.fim());

// Uma página aberta por `quem`; `perdida` é a foto cujo arquivo o servidor já não tem.
async function pagina(t, quem, caminho, pronto, { largura = 1280, perdida } = {}) {
  const { pg, erros } = await m.aparelho(t, quem, largura); pg.on('request', r => { if (/undefined/.test(r.url())) erros.push(r.url()); });
  let pedidos = 0; if (perdida) await pg.route(u => u.href.includes(perdida), r => { pedidos++; return r.fulfill({ status: 404, body: '' }); });
  await pg.goto(m.s.base + caminho); await pg.locator(pronto).first().waitFor({ state: 'attached', timeout: 15000 });
  await pg.locator('#opy-rum-banner').getByRole('button', { name: 'Agora não' }).click({ timeout: 2500 }).catch(() => {});
  const visor = () => pg.evaluate(() => { const d = document.querySelector('#opy-lightbox'), i = d?.querySelector('img'); return d?.open ? { src: i.getAttribute('src'), carregou: i.naturalWidth > 0, legenda: d.querySelector('.opy-lightbox-caption').textContent, alt: i.alt } : null; });
  return { pg, erros, visor, pedidos: () => pedidos, abriu: async (src, legenda) => { await ate(async () => (await visor())?.carregou, 4000); assert.deepEqual(await visor(), { src, carregou: true, legenda, alt: `Imagem ${legenda.replace(' / ', ' de ') || '1 de 1'} de ana` }); } };
}
const perfil = n => '/perfil/?u=' + encodeURIComponent(m.id[n]), ampliar = p => p.pg.locator('.pf-avatar').getByRole('button', { name: 'Ampliar foto' });

for (const largura of [390, 1280]) test(`foto grande: clicar e Enter abrem a foto de outra pessoa (${largura} px)`, async t => {
  const p = await pagina(t, 'beto', perfil('ana'), '.pf-avatar img', { largura });
  assert.ok(await p.pg.evaluate(() => { const caixa = s => JSON.stringify(document.querySelector(s)?.getBoundingClientRect()); return caixa('.pf-avatar-open') === caixa('.pf-avatar img'); }), 'a foto toda é clicável, não só o miolo');
  await p.pg.locator('.pf-avatar img').click({ force: true, timeout: 4000 }); await p.abriu(fotos[0], '');
  await p.pg.keyboard.press('Escape'); assert.equal(await p.visor(), null); await ampliar(p).focus({ timeout: 3000 }); await p.pg.keyboard.press('Enter'); await p.abriu(fotos[0], '');
  await p.pg.keyboard.press('Escape'); assert.ok(await p.pg.evaluate(() => document.activeElement.matches('.pf-avatar-open')), 'fechar devolve o foco à foto'); assert.deepEqual(p.erros, []);
});

test('foto grande: no próprio perfil também abre, e o botão pequeno continua a trocar a foto', async t => {
  const p = await pagina(t, 'ana', '/conta/', '.pf-avatar-btn', { largura: 390 });
  await ampliar(p).click({ timeout: 4000 }); await p.abriu(fotos[0], ''); await p.pg.keyboard.press('Escape');
  const escolha = p.pg.waitForEvent('filechooser', { timeout: 4000 }); await p.pg.locator('.pf-avatar-btn').click({ position: { x: 6, y: 6 } }); await escolha; // o canto em que os dois botões se sobrepõem
  assert.equal(await p.visor(), null);
});

test('foto grande: com o desenho padrão não há o que ampliar', async t => {
  const semFoto = await pagina(t, 'beto', perfil('caio'), '.pf-avatar .preview-avatar-default'); assert.equal(await semFoto.pg.locator('.pf-avatar button').count(), 0);
  const p = await pagina(t, 'beto', perfil('ana'), '.pf-avatar .preview-avatar-default', { perdida: fotos[0] }); assert.equal(await p.pg.locator('.pf-avatar button').count(), 0, 'o arquivo já não existe');
});

test('galeria: a foto escolhida abre no lugar certo, com as outras nas setas', async t => {
  const alheio = await pagina(t, 'beto', perfil('ana'), '.pf-3photo-btn'); await alheio.pg.locator('.pf-3photo-btn').nth(1).click(); await alheio.abriu(fotos[1], '2 / 3');
  await alheio.pg.locator('.opy-lightbox-nav.is-next').click(); await alheio.abriu(fotos[2], '3 / 3'); assert.deepEqual(alheio.erros, []);
  const proprio = await pagina(t, 'ana', '/conta/', '.pf-slot-img'); await proprio.pg.locator('.pf-slot-img').nth(2).click(); await proprio.abriu(fotos[2], '3 / 3'); assert.deepEqual(proprio.erros, []);
  const cx = await pagina(t, 'beto', '/conexao/', '.cx-grid-card'); await cx.pg.locator('.cx-grid-card', { hasText: 'ana' }).locator('.cx-grid-photo').click();
  await cx.pg.locator('.cx-gal-nav.next').click(); await cx.pg.locator('.cx-modal-stage img').click(); await cx.abriu(fotos[1], '2 / 3'); assert.deepEqual(cx.erros, []);
});

test('galeria: arquivo que falta vira desenho, não abre e sai da sequência', async t => {
  const perdida = fotos[1], desenho = '.preview-avatar-default';
  const alheio = await pagina(t, 'beto', perfil('ana'), `.pf-3photos ${desenho}`, { perdida }); assert.equal(await alheio.pg.locator('button.pf-3photo-btn').count(), 2);
  await alheio.pg.locator(`.pf-3photos ${desenho}`).click(); assert.equal(await alheio.visor(), null); await alheio.pg.locator('button.pf-3photo-btn').nth(1).click(); await alheio.abriu(fotos[2], '2 / 2');
  const proprio = await pagina(t, 'ana', '/conta/', `.pf-3slots ${desenho}`, { perdida }); assert.equal(await proprio.pg.locator('button.pf-slot-img').count(), 2); assert.equal(await proprio.pg.locator('.pf-slot-rm').count(), 3, 'a dona ainda a pode remover');
  const cx = await pagina(t, 'beto', '/conexao/', '.cx-grid-card', { perdida }); await cx.pg.locator('.cx-grid-card', { hasText: 'ana' }).locator('.cx-grid-photo').click();
  await cx.pg.locator('.cx-gal-nav.next').click(); await cx.pg.locator(`.cx-modal-stage ${desenho}`).click({ timeout: 4000 }); assert.equal(await cx.visor(), null); assert.equal(await cx.pg.locator(`.cx-modal-thumbs ${desenho}`).count(), 1);
  const antes = cx.pedidos(); for (let i = 0; i < 3; i++) await cx.pg.locator('.cx-gal-nav.next').click(); assert.equal(await cx.pg.locator(`.cx-modal-stage ${desenho}`).count(), 1); await espera(300); assert.equal(cx.pedidos(), antes, 'não volta a pedir o arquivo que falta');
  await cx.pg.locator('.cx-gal-nav.next').click(); await cx.pg.locator('.cx-modal-stage img').click(); await cx.abriu(fotos[2], '2 / 2');
  // Em falta logo a primeira, a que a janela mostra ao abrir.
  const c0 = await pagina(t, 'beto', '/conexao/', '.cx-grid-card', { perdida: fotos[0] }); await c0.pg.locator('.cx-grid-card', { hasText: 'ana' }).locator('.cx-grid-photo').click(); await c0.pg.locator(`.cx-modal-stage ${desenho}`).waitFor({ timeout: 4000 });
  // A página não se redesenha sem parar por causa da foto em falta.
  await alheio.pg.keyboard.press('Escape'); await alheio.pg.evaluate(() => { document.querySelector('.pf-3photos').dataset.marca = '1'; }); await espera(1500); assert.equal(await alheio.pg.locator('.pf-3photos[data-marca]').count(), 1);
});

test('galeria: a foto que está na tela abre, mesmo que as miniaturas não carreguem', async t => {
  const cx = await pagina(t, 'beto', '/conexao/', '.cx-grid-card'); await cx.pg.locator('.cx-grid-card', { hasText: 'ana' }).locator('.cx-grid-photo').click(); await cx.pg.locator('.cx-gal-nav.next').click();
  assert.equal(await cx.pg.evaluate(() => [...document.querySelectorAll('.cx-gal-thumb img')].map(i => i.dispatchEvent(new Event('error'))).length), 3);
  await cx.pg.locator('.cx-modal-stage img').click(); await cx.abriu(fotos[1], ''); assert.deepEqual(cx.erros, []);
});

test('Favoritos do Conexão: a lista mostra a foto, não o desenho padrão', async t => {
  await m.faz('beto', { action: 'conexao_favorite', targetKey: m.id.ana, favorited: true });
  const p = await pagina(t, 'beto', '/configuracoes/', '.cx-fav-who img'); assert.match(await p.pg.locator('.cx-fav-who img').getAttribute('src'), new RegExp(fotos[0].slice(-36)));
});
