// Grupos e solicitações de conversa: quem já tem conversa entra logo no grupo; quem não tem recebe um convite e decide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chatAction, chatSnapshot, chatUnreadCount, chatMedia } from '../../preview/server/chat.mjs';
import { purgeAccount } from '../../preview/server/lgpd.mjs';

const pessoa = (n, name, extra = {}) => ({ id: `${String(n).repeat(8)}-1111-4111-8111-111111111111`, name, ...extra });
const ana = pessoa(1, 'Ana'), beto = pessoa(2, 'Beto'), caio = pessoa(3, 'Caio'), dora = pessoa(4, 'Dora', { privacy: { messages: 'friends' } });
const k = p => `id:${p.id}`, DIA = 864e5;
// Ana e Beto são contatos; Caio recebe mensagens de todos e Dora só de amizades. Nenhum dos dois conhece Ana.
const mundo = () => structuredClone({ accounts: [ana, beto, caio, dora], dms: [], friends: { [k(ana)]: [k(beto)], [k(beto)]: [k(ana)] } });
const faz = (s, quem, body) => chatAction(s, quem, body);
const diz = (s, quem, toKey, text) => faz(s, quem, { action: 'dm', toKey, text, clientId: randomUUID() });
const ver = (s, quem, key = '') => chatSnapshot(s, quem, new URLSearchParams(key ? { key } : {}));
const recusa = (fn, status, texto) => assert.throws(fn, e => e.status === status && (!texto || texto.test(e.message)));
const grupo = (s, membros) => { faz(s, ana, { action: 'chat_group_create', name: 'Roda', members: membros.map(k) }); const g = s.chatGroups.at(-1); return { g, key: `group:${g.id}` }; };
const PORTAS = {
  'ao criar o grupo': (s, alvo) => grupo(s, [beto, alvo]),
  'ao adicionar ao grupo': (s, alvo) => { const r = grupo(s, [beto]); r.rt = faz(s, ana, { action: 'chat_group_invite', key: r.key, memberKey: k(alvo) }).rt; return r; }
};

for (const [porta, abre] of Object.entries(PORTAS)) {
  test(`grupo, ${porta}: quem não tem conversa com quem convida recebe um convite`, () => {
    for (const alvo of [caio, dora]) {
      const s = mundo(), { g, key, rt } = abre(s, alvo);
      assert.deepEqual(g.members, [k(ana), k(beto)], alvo.name); assert.deepEqual(g.invited, [k(alvo)], alvo.name);
      if (rt) assert.ok(rt.members.includes(k(alvo)), 'o convite chega em tempo real');
      diz(s, ana, key, 'antes do aceite');
      const v = ver(s, alvo); assert.deepEqual(v.invitations.map(i => i.key), [key]); assert.ok(!v.conversations.some(c => c.key === key)); assert.ok(!JSON.stringify(v).includes('antes do aceite'));
      recusa(() => diz(s, alvo, key, 'oi'), 404);
      faz(s, alvo, { action: 'chat_group_accept', key }); assert.ok(g.members.includes(k(alvo))); assert.deepEqual(g.invited, []);
      diz(s, ana, key, 'depois do aceite');
      const texto = JSON.stringify(ver(s, alvo, key).messages); assert.ok(texto.includes('depois do aceite')); assert.ok(!texto.includes('antes do aceite'));
    }
  });
  test(`grupo, ${porta}: contatos entram logo`, () => {
    const lacos = {
      amizade: s => { s.friends[k(ana)].push(k(caio)); s.friends[k(caio)] = [k(ana)]; },
      'seguem-se': s => { s.follows = { [ana.id]: [k(caio)], [caio.id]: [k(ana)] }; },
      'conversa aceita': s => { diz(s, ana, k(caio), 'oi'); diz(s, caio, k(ana), 'olá'); }
    };
    for (const [nome, liga] of Object.entries(lacos)) { const s = mundo(); liga(s); const { g } = abre(s, caio); assert.deepEqual(g.members, [k(ana), k(beto), k(caio)], nome); assert.deepEqual(g.invited, [], nome); }
  });
  test(`grupo, ${porta}: com bloqueio não há convite`, () => {
    const s = mundo(); s.chatBlocks = { [k(caio)]: [k(ana)] }; recusa(() => abre(s, caio), 403);
    assert.ok(!s.chatGroups.some(g => g.members.includes(k(caio)) || g.invited.includes(k(caio))));
  });
}

test('grupo: recusar encerra o convite, e o mesmo grupo não volta a convidar', () => {
  const s = mundo(), { g, key } = grupo(s, [beto, caio]);
  faz(s, caio, { action: 'chat_group_decline', key });
  assert.deepEqual(g.invited, []); assert.deepEqual(ver(s, caio).invitations, []); assert.ok(!g.members.includes(k(caio)));
  recusa(() => faz(s, ana, { action: 'chat_group_invite', key, memberKey: k(caio) }), 403, /não aceitou/);
  s.friends[k(ana)].push(k(caio)); s.friends[k(caio)] = [k(ana)]; // passaram a ser contatos
  faz(s, ana, { action: 'chat_group_invite', key, memberKey: k(caio) }); assert.ok(g.members.includes(k(caio)));
});

test('grupo antigo, sem os campos novos: convidar, aceitar e recusar funcionam', () => {
  for (const acao of ['chat_group_accept', 'chat_group_decline']) {
    const s = mundo(), { g, key } = grupo(s, [beto]); delete g.invited; delete g.joinedAt; delete g.joinedAfter;
    recusa(() => faz(s, caio, { action: acao, key }), 404);
    faz(s, ana, { action: 'chat_group_invite', key, memberKey: k(caio) }); faz(s, caio, { action: acao, key });
    assert.equal(g.members.includes(k(caio)), acao === 'chat_group_accept');
  }
});

test('grupo: o limite de 12 conta quem ainda não respondeu', () => {
  const s = mundo(), extra = Array.from({ length: 12 }, (_, i) => ({ id: randomUUID(), name: `P${i}` })); s.accounts.push(...extra);
  const { g, key } = grupo(s, extra.slice(0, 11)); assert.equal(g.invited.length, 11);
  recusa(() => faz(s, ana, { action: 'chat_group_invite', key, memberKey: k(extra[11]) }), 409);
});

test('solicitação: apagar a primeira mensagem não abre outra; ao fim de 7 dias, sim', () => {
  const s = mundo(); diz(s, ana, k(caio), 'primeira');
  recusa(() => diz(s, ana, k(caio), 'segunda'), 403);
  const apaga = () => faz(s, ana, { action: 'chat_delete', key: k(caio), messageId: s.dms.at(-1).id, scope: 'all' });
  apaga(); recusa(() => diz(s, ana, k(caio), 'outra vez'), 403, /apagou/);
  assert.equal(s.dms.length, 1); assert.deepEqual(ver(s, caio).requests || [], [], 'quem recebe não vê uma solicitação vazia');
  s.dms[0].createdAt = Date.now() - 7 * DIA - 1000; diz(s, ana, k(caio), 'uma semana depois'); assert.equal(s.dms.length, 2);
  const livre = mundo(); diz(livre, ana, k(caio), 'primeira'); faz(livre, ana, { action: 'chat_delete', key: k(caio), messageId: livre.dms[0].id, scope: 'all' });
  livre.friends[k(ana)].push(k(caio)); livre.friends[k(caio)] = [k(ana)]; diz(livre, ana, k(caio), 'agora são contatos'); assert.equal(livre.dms.length, 2);
});

test('grupo: um bloqueio depois do convite esconde o convite, o nome novo e a foto', () => {
  const s = mundo(), { g, key } = grupo(s, [beto, caio]); g.avatarId = randomUUID();
  faz(s, caio, { action: 'chat_block', key: k(ana), blocked: true });
  faz(s, ana, { action: 'chat_group_update', key, name: 'recado depois do bloqueio' });
  assert.deepEqual(ver(s, caio).invitations, []); assert.equal(chatUnreadCount(s, caio), 0); assert.equal(chatMedia(s, caio, g.avatarId), null);
  faz(s, caio, { action: 'chat_block', key: k(ana), blocked: false });
  assert.equal(ver(s, caio).invitations.length, 1); assert.equal(chatUnreadCount(s, caio), 1);
});

test('grupo: a purga da conta também apaga a marca de convite recusado', () => {
  const s = mundo(), { g, key } = grupo(s, [beto, caio]);
  faz(s, caio, { action: 'chat_group_decline', key });
  purgeAccount(s, caio.id);
  assert.deepEqual(g.declined, []);
});

test('tela: os avisos de grupo distinguem quem entrou de quem só foi convidado', () => {
  const tela = readFileSync(new URL('../../preview/chat.js', import.meta.url), 'utf8');
  const expr = nome => new RegExp(`const ${nome}=(.+?);\\r?\\n`).exec(tela)[1];
  const entrou = new Function('data', 'selected', 'p', `return ${expr('entrou')}`), convites = new Function('selectedMap', 'created', `return ${expr('convites')}`);
  const s = mundo(), { key } = grupo(s, [beto, caio]), data = ver(s, ana, key);
  assert.equal(!!entrou(data, data.selected, { key: k(beto) }), true); assert.equal(!!entrou(data, data.selected, { key: k(caio) }), false);
  assert.equal(convites(new Map([[k(beto), 1], [k(caio), 1]]), data.conversations.find(c => c.key === key)), 1);
});

for (const [porta, abre] of Object.entries(PORTAS)) {
  test(`grupo, ${porta}: quem recusou a conversa não é convidado por essa pessoa`, () => {
    const s = mundo(); diz(s, ana, k(caio), 'oi'); faz(s, caio, { action: 'chat_request_decline', key: k(ana) });
    recusa(() => abre(s, caio), 403, /não aceitou a conversa/); assert.deepEqual(ver(s, caio).invitations, []);
    // Quem recusou pode convidar: a escolha era dessa pessoa.
    faz(s, caio, { action: 'chat_group_create', name: 'Outra', members: [k(ana)] }); assert.deepEqual(s.chatGroups.at(-1).invited, [k(ana)]); assert.equal(ver(s, ana).invitations.length, 1);
  });
}

test('grupo: quem administra vê os convites pendentes e pode cancelá-los', () => {
  const s = mundo(), { g, key } = grupo(s, [beto, caio, dora]);
  assert.deepEqual(ver(s, ana, key).selected.invited.map(p => p.name), ['Caio', 'Dora']); assert.deepEqual(ver(s, beto, key).selected.invited, [], 'só a administração');
  const { rt } = faz(s, ana, { action: 'chat_group_remove', key, memberKey: k(caio) }); assert.ok(rt.members.includes(k(caio)), 'o convite sai logo da tela de quem o recebeu');
  assert.deepEqual(ver(s, ana, key).selected.invited.map(p => p.name), ['Dora']); assert.deepEqual(ver(s, caio).invitations, []);
  recusa(() => faz(s, caio, { action: 'chat_group_accept', key }), 404); assert.deepEqual(g.members, [k(ana), k(beto)]);
  delete g.invited; faz(s, ana, { action: 'chat_group_remove', key, memberKey: k(beto) }); assert.deepEqual(g.members, [k(ana)], 'grupo antigo, sem a lista de convites');
});

test('grupo: o convite diz de quem é o grupo', () => {
  const s = mundo(); grupo(s, [caio]);
  assert.deepEqual(ver(s, caio).invitations[0].by, { key: k(ana), name: 'Ana' });
  s.accounts[0].deactivatedAt = Date.now(); assert.equal(ver(s, caio).invitations[0]?.by || null, null, 'conta desativada não aparece');
});

test('grupo: recusar a conversa esconde o convite que já tinha chegado; quem muda de ideias volta a vê-lo', () => {
  for (const porOutro of [false, true]) {
    const s = mundo(); diz(s, ana, k(caio), 'oi'); if (!porOutro) grupo(s, [beto, caio]);
    faz(s, caio, { action: 'chat_request_decline', key: k(ana) });
    if (porOutro) { const r = grupo(s, [beto]); faz(s, ana, { action: 'chat_group_admin', key: r.key, memberKey: k(beto) }); faz(s, beto, { action: 'chat_group_invite', key: r.key, memberKey: k(caio) }); }
    const key = `group:${s.chatGroups.at(-1).id}`;
    faz(s, ana, { action: 'chat_group_update', key, name: 'recado depois da recusa' });
    assert.deepEqual(ver(s, caio).invitations, []); assert.equal(chatUnreadCount(s, caio), 0);
    diz(s, caio, k(ana), 'mudei de ideias'); assert.equal(ver(s, caio).invitations.length, 1);
  }
});
