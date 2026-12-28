// BIOMAS: o cruzamento com o Guardião e a sugestão de espécies usam só registros aprovados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { biomasAction, biomasView } from '../../preview/server/biomas.mjs';
import { DENUNCIA_STATUSES, guardiaoView } from '../../preview/server/guardiao.mjs';

const LOCAL = { latitude: -4.2, longitude: -55.9 };
const autor = { id: 'autor-1', name: 'Autor', role: 'member' };
const membro = { id: 'membro-9', name: 'Membro', role: 'member' };
const admin = { id: 'adm-1', name: 'Admin', role: 'admin' };
const PUBLICOS = ['aprovado', 'verificado'];
const OUTROS = [...DENUNCIA_STATUSES.filter(s => !PUBLICOS.includes(s)), undefined];

const ocorrencia = status => ({ id: `oc-${status}`, tipo: 'garimpo', descricao: `Relato ${status}`, status, anonimo: true, authorId: autor.id, ...LOCAL, createdAt: 1000 });
const novo = (...estados) => ({ accounts: [autor, membro, admin], guardiao: { denuncias: estados.map(ocorrencia) } });
const cruzamento = (state, me) => biomasView(state, me, new URLSearchParams(), 2000).cruzamento;

test('cruzamento: entram só as ocorrências aprovadas ou verificadas', () => {
  assert.ok(OUTROS.length >= 6);
  for (const me of [null, membro, autor, admin]) {
    const base = cruzamento(novo(...PUBLICOS), me);
    assert.deepEqual(base.alertas.map(a => a.titulo).sort(), ['Relato aprovado', 'Relato verificado']);
    for (const s of OUTROS) assert.deepEqual(cruzamento(novo(s, ...PUBLICOS), me), base, `${me?.id}: ${s}`);
    assert.deepEqual(cruzamento(novo(...OUTROS), me), cruzamento(novo(), me));
  }
  // O mesmo conjunto que o Guardião mostra a qualquer membro.
  assert.deepEqual(guardiaoView(novo(...OUTROS, ...PUBLICOS), membro).denuncias.map(d => d.status).sort(), PUBLICOS);
});

test('espécie: entra no cruzamento e nas sugestões só depois de aprovada', () => {
  const state = novo('aprovado');
  const ve = me => ({ cruzamento: cruzamento(state, me), sugestoes: biomasAction(state, me, { action: 'biomas_ia_sugerir', bioma: 'amazonia', pistas: 'zzteste' }, 2000).sugestoes });
  const status = s => biomasAction(state, admin, { action: 'biomas_especie_status', id: especie.id, status: s }, 2000);
  const contas = [membro, autor, admin], antes = contas.map(ve);

  const { especie } = biomasAction(state, autor, { action: 'biomas_especie_create', reino: 'fauna', nomePopular: 'Zzteste', habitat: 'Beira do rio', conservacao: 'ameacada', bioma: 'amazonia', ...LOCAL }, 2000);
  assert.equal(especie.status, 'pendente');
  assert.deepEqual(contas.map(ve), antes);

  status('aprovado');
  for (const v of contas.map(ve)) {
    assert.ok(v.cruzamento.alertas[0].especies.some(e => e.id === especie.id));
    assert.equal(v.sugestoes[0].nomePopular, 'Zzteste');
  }

  status('rejeitado');
  assert.deepEqual(contas.map(ve), antes);
});
