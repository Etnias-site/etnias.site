// Conversa sem internet: a mensagem de texto fica guardada no aparelho, segue uma vez só quando a rede volta e some ao sair da conta.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { montar, ate, espera } = require('./helpers-navegador.cjs');

const FILA = 'opy_chat_outbox:', DIA = 864e5;
let m; test.before(async () => { m = await montar(); }); test.after(() => m?.fim());

// Cada caso tem o seu par de contas, que já conversam. `rede(false)` corta só a API: a página continua a abrir, como faz o service worker.
async function par(t, n) {
  const a = `ana${n}`, b = `beto${n}`; await m.conta(a, b); await m.seguemSe(a, b);
  const { pg, erros, entra, estado, abre } = await m.aparelho(t, a), corta = r => r.abort('internetdisconnected');
  return {
    pg, erros, estado, a, b, sessao: entra, abre: () => abre(b),
    rede: async (ha, avisa = true) => { ha ? await pg.unroute('**/api/community**', corta) : await pg.route('**/api/community**', corta); if (avisa) await pg.evaluate(e => window.dispatchEvent(new Event(e)), ha ? 'online' : 'offline'); },
    escreve: async texto => { await pg.fill('#chat-text', texto); await pg.click('#chat-send'); await pg.locator('.chat-bubble', { hasText: texto }).first().waitFor({ timeout: 5000 }); },
    fila: () => pg.evaluate(p => Object.keys(localStorage).filter(k => k.startsWith(p)).flatMap(k => JSON.parse(localStorage.getItem(k)).map(x => x.job.text)), FILA),
    // O que chegou à outra pessoa, pela ordem em que ela lê.
    recebidas: async () => (await m.s.get(`/api/community?view=chat&key=${encodeURIComponent(m.id[a])}`, { cookie: m.ck[b] })).data.messages.map(x => x.text)
  };
}

test('sem rede: a mensagem fica guardada, continua lá depois de recarregar e chega uma vez só, por ordem', async t => {
  const p = await par(t, 1); await p.abre(); await p.rede(false);
  await p.escreve('primeira sem rede'); await p.escreve('segunda sem rede');
  assert.match(await ate(async () => (/guardada/.test(await p.estado()) ? p.estado() : '')) || await p.estado(), /guardada neste aparelho/);
  await p.pg.reload(); assert.match(await ate(async () => (/2 mensagens/.test(await p.estado()) ? p.estado() : '')) || await p.estado(), /2 mensagens.*guardadas neste aparelho/, 'o aviso depois de recarregar');
  await p.rede(true); await ate(async () => (await p.recebidas()).length >= 2);
  assert.deepEqual(await p.recebidas(), ['primeira sem rede', 'segunda sem rede']); assert.deepEqual(await ate(async () => ((await p.fila()).length ? '' : [])) || await p.fila(), []);
  await p.pg.reload(); await espera(1500); assert.equal((await p.recebidas()).length, 2, 'recarregar não repete o envio'); assert.deepEqual(p.erros, []);
});

test('sem rede: volta sem o aviso do navegador, e o que só perdeu a resposta não se duplica', async t => {
  const p = await par(t, 2); await p.abre();
  const engole = async r => { if (r.request().method() === 'POST') await r.fetch(); await r.abort('internetdisconnected'); };
  await p.pg.route('**/api/community**', engole); await p.escreve('chegou sem resposta'); await ate(async () => (await p.recebidas()).length);
  assert.deepEqual(await p.recebidas(), ['chegou sem resposta']); assert.deepEqual(await p.fila(), ['chegou sem resposta']);
  await p.pg.unroute('**/api/community**', engole);
  assert.ok(await ate(async () => (await p.fila()).length === 0, 30000), 'segue sozinha, sem o evento online'); assert.deepEqual(await p.recebidas(), ['chegou sem resposta']);
});

test('sem rede: uma mensagem nova não passa à frente das que esperavam', async t => {
  const p = await par(t, 7); await p.abre(); await p.rede(false); await p.escreve('antes'); await ate(async () => /guardada/.test(await p.estado()));
  await p.rede(true, false); await p.escreve('depois'); assert.ok(await ate(async () => (await p.recebidas()).length === 2, 6000), 'as duas seguem logo'); assert.deepEqual(await p.recebidas(), ['antes', 'depois']);
  // Entregue, sai logo da fila: mudar de conversa a seguir não a envia outra vez.
  let envios = 0; p.pg.on('request', r => { if ((r.postData() || '').includes('já entregue')) envios++; });
  await p.escreve('já entregue'); await p.pg.click('#chat-back'); await espera(5000); assert.equal(envios, 1); assert.deepEqual(await p.fila(), []); assert.equal((await p.recebidas()).length, 3);
});

test('sem rede: descartar tira a mensagem do aparelho e ela não segue', async t => {
  const p = await par(t, 3); await p.abre(); await p.rede(false); await p.escreve('não quero enviar');
  await p.pg.getByRole('button', { name: 'Descartar' }).click({ timeout: 6000 }); assert.deepEqual(await p.fila(), []); assert.equal(await p.pg.locator('.chat-bubble', { hasText: 'não quero enviar' }).count(), 0);
  await p.rede(true); await espera(1500); assert.deepEqual(await p.recebidas(), []);
  // Descartada noutra aba (sai só do que está guardado): a mensagem seguinte não a leva atrás.
  await p.rede(false); await p.escreve('descartada noutra aba'); await ate(async () => /guardada/.test(await p.estado())); await p.pg.evaluate(p => Object.keys(localStorage).filter(k => k.startsWith(p)).forEach(k => localStorage.removeItem(k)), FILA);
  await p.rede(true, false); await p.escreve('só esta'); await ate(async () => (await p.recebidas()).length); await espera(500); assert.deepEqual(await p.recebidas(), ['só esta']);
  // Teto de 50: a seguinte não fica guardada, e a tela di-lo.
  await p.rede(false); await p.pg.evaluate(([k, para]) => localStorage.setItem(k, JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ at: Date.now(), job: { action: 'dm', toKey: para, text: 'cheia ' + i, clientId: crypto.randomUUID(), replyTo: null } })))), [FILA + m.id[p.a].slice(3), m.id[p.b]]);
  await p.escreve('uma a mais'); assert.equal(await ate(() => p.pg.locator('.chat-row-body', { hasText: 'uma a mais' }).locator('.chat-retry-inline').first().innerText()), 'Falhou · Reenviar'); assert.equal((await p.fila()).length, 50);
});

test('sem rede: a recusa do servidor não fica a repetir-se', async t => {
  const p = await par(t, 4); await p.abre(); await p.rede(false); await p.escreve('depois do bloqueio');
  await m.faz(p.b, { action: 'chat_block', key: m.id[p.a], blocked: true });
  let envios = 0; p.pg.on('request', r => { if (r.method() === 'POST' && (r.postData() || '').includes('depois do bloqueio')) envios++; });
  await p.rede(true); assert.ok(await ate(async () => (await p.fila()).length === 0, 4000), 'tenta logo que a rede volta e sai da fila'); await espera(5000); assert.equal(envios, 1); assert.deepEqual(await p.recebidas(), []);
});

test('sem rede: servidor cheio ou avariado não perde a mensagem nem a repete sem pausa', async t => {
  const p = await par(t, 8); await p.abre(); let vezes = 0;
  // A rede acabou de voltar: só essa vez dispensa a pausa.
  await Promise.all([p.pg.waitForResponse(r => r.url().includes('view=chat')), p.pg.evaluate(() => window.dispatchEvent(new Event('online')))]);
  const avaria = r => (r.request().postData() || '').includes('espera a vez') ? r.fulfill({ status: ++vezes === 1 ? 429 : 500, contentType: 'application/json', body: '{"error":"Tente daqui a pouco."}' }) : r.continue();
  await p.pg.route('**/api/community**', avaria); await p.escreve('espera a vez'); await ate(async () => vezes === 1); await espera(5500);
  assert.equal(vezes, 1, 'há uma pausa entre tentativas'); assert.deepEqual(await p.fila(), ['espera a vez']);
  assert.ok(await ate(async () => vezes >= 2), 'volta a tentar'); assert.deepEqual(await p.fila(), ['espera a vez']);
  await p.pg.unroute('**/api/community**', avaria); await p.pg.evaluate(() => window.dispatchEvent(new Event('online')));
  assert.ok(await ate(async () => (await p.recebidas()).length === 1)); assert.deepEqual(await p.recebidas(), ['espera a vez']);
  // Um 200 que não veio do servidor (a página de entrada de uma rede pública) não conta como entrega.
  let falsos = 0; await p.pg.route('**/api/community**', r => ((r.request().postData() || '').includes('na rede do hotel') && !falsos++ ? r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Entre na rede</h1>' }) : r.fallback()));
  await p.escreve('na rede do hotel'); assert.ok(await ate(async () => (await p.recebidas()).length === 2, 30000), 'volta a tentar'); assert.equal(falsos, 2);
});

test('sem rede: sair da conta apaga o que estava guardado', async t => {
  const p = await par(t, 5); await p.abre(); await p.rede(false); await p.escreve('fica só até sair'); assert.deepEqual(await p.fila(), ['fica só até sair']); await p.rede(true, false);
  await p.pg.goto(`${m.s.base}/conta/`).catch(() => {}); await p.pg.evaluate(() => document.querySelector('[data-opy-logout],#preview-logout,#opy-account-logout').click()); await p.pg.waitForURL(/entrar/, { timeout: 15000 });
  assert.deepEqual(await p.fila(), []);
});

test('sem rede: outra conta no mesmo aparelho não vê nem envia; passados 7 dias, nada segue', async t => {
  const p = await par(t, 6), c = 'caio6'; await m.conta(c); await m.seguemSe(c, p.b);
  const doCaio = async () => (await m.s.get(`/api/community?view=chat&key=${encodeURIComponent(m.id[c])}`, { cookie: m.ck[p.b] })).data.messages.map(x => x.text);
  await p.abre(); await p.rede(false); await p.escreve('segredo da ana'); await ate(async () => /guardada/.test(await p.estado()));
  // A troca foi noutra aba: a página da Ana ainda está aberta, na conversa com a mesma pessoa.
  await p.sessao(c); await p.rede(true, false); assert.ok(await ate(async () => (await p.fila()).length === 0), 'a fila da outra conta sai do aparelho');
  assert.ok(await ate(async () => !(await p.pg.locator('body').innerText()).includes('segredo da ana'), 6000), 'a tela deixa de mostrar o que a outra conta escreveu');
  await p.abre(); await p.escreve('oi do caio'); await ate(async () => (await doCaio()).length); await espera(500); assert.deepEqual(await doCaio(), ['oi do caio']); assert.deepEqual(await p.recebidas(), []);
  await p.sessao(p.a); await p.pg.evaluate(([k, para, at]) => localStorage.setItem(k, JSON.stringify([{ at, job: { action: 'dm', toKey: para, text: 'velha de oito dias', clientId: crypto.randomUUID(), replyTo: null } }])), [FILA + m.id[p.a].slice(3), m.id[p.b], Date.now() - 8 * DIA]);
  await p.abre(); await espera(1500); assert.deepEqual(await p.recebidas(), []); assert.deepEqual(await p.fila(), []);
});

test('sem rede: a conta mudou noutra aba: o que uma pessoa escreveu não segue em nome da outra', async t => {
  const p = await par(t, 9), c = 'caio9'; await m.conta(c); await m.seguemSe(c, p.b);
  const doCaio = async () => (await m.s.get(`/api/community?view=chat&key=${encodeURIComponent(m.id[c])}`, { cookie: m.ck[p.b] })).data.messages.map(x => x.text);
  // Três maneiras de a página antiga da Ana voltar a enviar, já com a sessão do Caio.
  const guardada = async texto => { await p.rede(false); await p.escreve(texto); await ate(async () => /guardada/.test(await p.estado())); await p.sessao(c); };
  await p.abre(); await guardada('o navegador avisa'); await p.rede(true); await ate(async () => !(await p.fila()).length); await espera(800); assert.deepEqual(await doCaio(), []);
  await p.sessao(p.a); await p.abre(); await guardada('alguém toca'); await p.rede(true, false); await p.pg.getByRole('button', { name: /Reenviar/ }).click({ timeout: 3000 }).catch(() => {}); await ate(async () => !(await p.fila()).length); await espera(800); assert.deepEqual(await doCaio(), []);
  await p.sessao(p.a); await p.abre(); let solta; const presa = new Promise(r => { solta = r; }), prende = async r => { if (!(r.request().postData() || '').includes('presa')) return r.fallback(); await presa; await r.abort('timedout').catch(() => {}); };
  await p.pg.route('**/api/community**', prende); await p.escreve('presa'); await p.escreve('logo atrás'); await p.sessao(c); solta(); await ate(async () => !(await p.fila()).length); await espera(800); assert.deepEqual(await doCaio(), []); assert.deepEqual(await p.recebidas(), []);
  // Anexo com legenda, escolhido pela Ana e enviado depois da troca.
  await p.pg.unroute('**/api/community**', prende); await p.sessao(p.a); await p.abre(); await p.pg.setInputFiles('#chat-file', { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('nota da ana') }); await ate(async () => /Anexo pronto/.test(await p.estado()));
  await p.sessao(c); await p.pg.click('#chat-send', { timeout: 3000 }).catch(() => {}); await espera(1500); assert.deepEqual(await doCaio(), []);
  // Com o diálogo aberto a página não se atualiza: encaminhar depois da troca também não segue.
  await m.faz(p.a, { action: 'dm', toKey: m.id[p.b], text: 'só nossa', clientId: randomUUID() }); await p.sessao(p.a); await p.abre(); await p.pg.locator('.chat-bubble-more').first().click(); await p.pg.getByRole('button', { name: 'Encaminhar texto' }).click(); await p.pg.locator('#chat-dialog select').selectOption(m.id[p.b]);
  await p.sessao(c); await p.pg.locator('#chat-dialog').getByRole('button', { name: 'Encaminhar', exact: true }).click({ timeout: 3000 }).catch(() => {}); await espera(1500); assert.deepEqual(await doCaio(), []);
  // A página da Ana ficou aberta por trás. O Caio escreveu sem rede noutra aba e fechou-a: a mensagem dele não se perde.
  await p.sessao(p.a); await p.abre(); await p.pg.evaluate(() => Object.defineProperty(document, 'hidden', { get: () => true })); await p.sessao(c);
  await p.pg.evaluate(([k, para]) => { localStorage.setItem(k, JSON.stringify([{ at: Date.now(), job: { action: 'dm', toKey: para, text: 'do caio', clientId: crypto.randomUUID(), replyTo: null } }])); window.dispatchEvent(new Event('online')); }, [FILA + m.id[c].slice(3), m.id[p.b]]);
  await ate(async () => (await doCaio()).length); assert.deepEqual(await doCaio(), ['do caio']);
});

test('sem rede: um pedido pendurado não atrasa a volta da rede; com o tempo real ligado, o que falhou também segue', async t => {
  const p = await par(t, 10); await p.abre(); let presos = 0, prende = true;
  await p.pg.route('**/api/community**', r => (prende && r.request().method() === 'GET' && r.request().url().includes('view=chat') ? void presos++ : r.fallback())); await ate(async () => presos); await m.faz(p.b, { action: 'dm', toKey: m.id[p.a], text: 'novidade', clientId: randomUUID() });
  prende = false; await p.rede(true); assert.ok(await ate(async () => p.pg.locator('.chat-bubble', { hasText: 'novidade' }).count()), 'a conversa atualiza-se logo');
  await p.pg.evaluate(() => { window.OpyRealtime.isConnected = () => true; }); let vezes = 0; const avaria = r => ((r.request().postData() || '').includes('na avaria') && !vezes++ ? r.fulfill({ status: 502, contentType: 'text/html', body: '<h1>502</h1>' }) : r.fallback());
  await p.pg.route('**/api/community**', avaria); await p.escreve('na avaria'); assert.ok(await ate(async () => (await p.recebidas()).includes('na avaria'), 45000), 'segue sozinha'); assert.equal(vezes, 2);
});

test('sem rede: a mensagem citada foi apagada entretanto: a resposta segue, sem a citação', async t => {
  const p = await par(t, 11); await m.faz(p.b, { action: 'dm', toKey: m.id[p.a], text: 'pergunta', clientId: randomUUID() }); await p.abre(); await p.rede(false);
  await p.pg.locator('.chat-bubble-more').first().click(); await p.pg.getByRole('button', { name: 'Responder' }).click(); await p.escreve('resposta');
  const { messages } = (await m.s.get(`/api/community?view=chat&key=${encodeURIComponent(m.id[p.a])}`, { cookie: m.ck[p.b] })).data; await m.faz(p.b, { action: 'chat_delete', messageId: messages[0].id, scope: 'all' });
  await p.rede(true); await ate(async () => (await p.recebidas()).length === 2); assert.deepEqual(await p.recebidas(), ['', 'resposta']); assert.deepEqual(await p.fila(), []); assert.equal(await p.pg.locator('.chat-retry-inline').count(), 0);
});

test('sem rede: a fila adulterada só envia mensagens, não executa HTML e não trava o chat', async t => {
  const p = await par(t, 12), html = '<img src=x onerror="window.furo=1">', acoes = []; await p.abre(); p.pg.on('request', r => { const a = /"action":"(\w+)"/.exec(r.postData() || ''); if (a) acoes.push(a[1]); });
  const poe = v => p.pg.evaluate(([k, x]) => localStorage.setItem(k, x), [FILA + m.id[p.a].slice(3), JSON.stringify(v)]), entrada = job => ({ at: Date.now(), job: { toKey: m.id[p.b], clientId: randomUUID(), text: html, ...job }, reply: { id: html, fromName: html, text: html } });
  await poe([null, { at: Date.now() }, entrada({ action: 'chat_block', text: 'bloqueia', key: m.id[p.b], blocked: true }), entrada({ action: 'logout', text: 'sai' }), entrada({ action: 'dm', text: { a: 1 } }), entrada({ action: 'dm' }), entrada({ action: 'dm', text: 'verdadeira', uploadedMediaId: randomUUID() })]);
  await p.pg.reload(); assert.ok(await ate(async () => (await p.recebidas()).includes('verdadeira'))); assert.deepEqual(await p.recebidas(), ['verdadeira']); assert.deepEqual(acoes.filter(a => !/^(dm|chat_read)$/.test(a)), []); assert.equal(await p.pg.evaluate(() => window.furo), undefined);
  for (const [i, v] of [{ a: 1 }, 'x', [null], [{ ...entrada({ action: 'dm' }), at: 1e20 }], [{ ...entrada({ action: 'dm' }), at: String(Date.now()) }]].entries()) { await poe(v); await p.pg.reload(); await p.pg.locator('#chat-form').waitFor(); await p.escreve('normal ' + i); assert.ok(await ate(async () => (await p.recebidas()).includes('normal ' + i)), 'o envio normal continua ' + i); }
  assert.deepEqual(p.erros, []);
});
