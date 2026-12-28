// Convites de grupo na tela: quem cria, quem recebe e quem administra.
const test = require('node:test');
const assert = require('node:assert/strict');
const { montar, ate } = require('./helpers-navegador.cjs');

let m; test.before(async () => { m = await montar(); }); test.after(() => m?.fim());

test('grupo: criar com um contato e um desconhecido, recusar, convidar de novo, cancelar e aceitar', async t => {
  await m.conta('ana', 'beto', 'caio', 'dora'); await m.seguemSe('ana', 'beto');
  const ana = await m.aparelho(t, 'ana'), { pg } = ana, corpo = pg.locator('#chat-dialog-body');
  // Uma atualização da conversa pode apagar o aviso antes de ele ser lido: guarda-se tudo o que passa por #chat-status, e cada leitura gasta o que leu.
  await pg.addInitScript(() => addEventListener('DOMContentLoaded', () => { window.avisos = []; new MutationObserver(rs => rs.forEach(r => r.addedNodes.forEach(n => window.avisos.push(n.textContent.trim())))).observe(document.querySelector('#chat-status'), { childList: true }); }));
  await ana.abre();
  const diz = async re => { assert.match(await ate(() => pg.evaluate(r => { const v = window.avisos.find(x => new RegExp(r).test(x)); if (v) window.avisos = []; return v; }, re.source)) || await ana.estado(), re); };
  const menu = async nome => { if (await pg.locator('#chat-dialog[open]').count()) await pg.keyboard.press('Escape'); await pg.locator('#chat-options').click(); await pg.getByRole('menuitem', { name: nome }).click(); };
  const convida = async nome => { await menu('Adicionar participante'); await corpo.locator('input[type=search]').fill(nome); await pg.locator('.chat-person-btn', { hasText: nome }).first().click(); };

  await pg.locator('#chat-new-group').click(); assert.ok(await ate(() => pg.evaluate(() => document.activeElement?.type === 'search')), 'o diálogo abre com a busca em foco'); await corpo.getByLabel('Nome do grupo ou reunião').fill('Roda de teste');
  for (const nome of ['beto', 'caio']) { await corpo.locator('input[type=search]').fill(nome); await corpo.locator('.chat-pick label', { hasText: nome }).locator('input').check(); }
  await corpo.locator('button', { hasText: /criar|formalizar/i }).first().click();
  await diz(/^Grupo criado com 1 participante\(s\)\. 1 convite\(s\) aguardando resposta\.$/);
  await menu(/^Participantes \(2\)/); assert.match(await corpo.innerText(), /caio · convite sem resposta\s+Cancelar convite/); assert.ok((await ana.sobraLargura()) <= 0);

  const caio = await m.aparelho(t, 'caio'); await caio.abre(); const cartao = caio.pg.locator('.chat-invite');
  assert.match(await cartao.innerText(), /Convite: Roda de teste · grupo de ana/); assert.match(await cartao.locator('a').getAttribute('href'), /\/perfil\/\?u=/); assert.ok((await caio.sobraLargura()) <= 0);
  await cartao.getByRole('button', { name: 'Recusar' }).click(); assert.ok(await ate(async () => (await cartao.count()) === 0), 'recusar tira o convite');

  await ana.abre(new URL(pg.url()).searchParams.get('p')); await convida('caio'); assert.match(await ate(() => pg.locator('#chat-dialog-error').innerText()), /não aceitou o convite/, 'a recusa lê-se no diálogo');
  await convida('dora'); await diz(/^Convite enviado a dora\.$/);
  const dora = await m.aparelho(t, 'dora', 1280), convite = dora.pg.locator('.chat-invite'); await dora.abre(); assert.equal(await convite.count(), 1);
  await menu(/^Participantes/); await corpo.getByRole('button', { name: 'Cancelar convite' }).click(); await ate(async () => !(await pg.locator('#chat-dialog[open]').count()));
  await dora.abre(); assert.equal(await convite.count(), 0, 'cancelar tira o convite');
  await convida('dora'); await diz(/^Convite enviado a dora\.$/); await dora.abre(); await convite.getByRole('button', { name: 'Aceitar' }).click();
  assert.ok(await ate(async () => (await m.s.get('/api/community?view=chat', { cookie: m.ck.dora })).data.conversations.some(c => c.name === 'Roda de teste')), 'aceitar põe a pessoa no grupo');
  assert.deepEqual([...ana.erros, ...caio.erros, ...dora.erros], []);
});
