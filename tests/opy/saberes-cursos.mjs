import test from 'node:test';
import assert from 'node:assert/strict';
import { saberesAction, saberesView, saberesSummaryForAdmin } from '../../preview/server/saberes.mjs';

const admin = { id: 'a0000000-0000-4000-8000-000000000001', name: 'Equipe Admin', username: 'admin', role: 'admin' };
const prof = { id: 'a0000000-0000-4000-8000-000000000002', name: 'Prof.ª Tainá', username: 'taina' };
const aluno = { id: 'a0000000-0000-4000-8000-000000000003', name: 'Cauã', username: 'caua' };

test('saberes-cursos: instrutor externo propõe curso pago, admin avalia e libera matrícula manualmente', () => {
  const state = { accounts: [admin, prof, aluno], trilhas: [], trilhaProgress: {} };

  // 1. Instrutor externo propõe curso técnico pago -> fica pendente.
  const prop = saberesAction(state, prof, {
    action: 'trilha_propose',
    title: 'Agrofloresta Prática',
    summary: 'Curso técnico completo de manejo agroflorestal.',
    category: 'tecnico',
    accessMode: 'pago',
    price: 49.9,
    instructor: 'Instituto Floresta Viva',
    workloadHours: 20,
    lessons: [
      { title: 'Introdução', text: 'Texto exclusivo da aula 1.', video: 'https://youtu.be/dQw4w9WgXcQ' },
      { title: 'Plantio', text: 'Texto exclusivo da aula 2.' }
    ]
  });
  assert.ok(prop.id);
  assert.equal(saberesSummaryForAdmin(state).pendingCourses, 1);

  // Invisível para outros alunos enquanto pendente, visível para autor e admin.
  assert.equal(saberesView(state, aluno).trilhas.length, 0);
  assert.equal(saberesView(state, prof).trilhas.length, 1);
  assert.equal(saberesView(state, admin).trilhas.length, 1);

  // Aluno comum não pode aprovar.
  assert.throws(() => saberesAction(state, aluno, { action: 'trilha_review', id: prop.id, decision: 'aprovar' }), e => e.status === 403);

  // 2. Admin aprova -> curso vai ao ar.
  saberesAction(state, admin, { action: 'trilha_review', id: prop.id, decision: 'aprovar' });
  assert.equal(saberesSummaryForAdmin(state).pendingCourses, 0);
  const alunoList = saberesView(state, aluno).trilhas;
  assert.equal(alunoList.length, 1);
  assert.equal(alunoList[0].category, 'tecnico');
  assert.equal(alunoList[0].priceCents, 4990);
  assert.equal(alunoList[0].hasAccess, false);

  // 3. Sem matrícula liberada, aulas ficam trancadas e conteúdo oculto.
  const lockedDetail = saberesView(state, aluno, new URLSearchParams({ id: prop.id })).trilha;
  assert.equal(lockedDetail.lessons[0].locked, true);
  assert.equal(lockedDetail.lessons[0].text, '');
  assert.equal(lockedDetail.lessons[0].youtube, '');
  assert.throws(() => saberesAction(state, aluno, { action: 'trilha_start', id: prop.id }), e => e.status === 403);

  // 4. Aluno solicita matrícula -> pendente para o Admin.
  saberesAction(state, aluno, { action: 'trilha_enroll', id: prop.id });
  assert.equal(saberesSummaryForAdmin(state).pendingAccess, 1);

  // 5. Admin libera matrícula por @usuário -> aluno acessa aulas e marca concluída.
  saberesAction(state, admin, { action: 'trilha_access_set', id: prop.id, username: '@caua', grant: true });
  assert.equal(saberesSummaryForAdmin(state).pendingAccess, 0);
  const openDetail = saberesView(state, aluno, new URLSearchParams({ id: prop.id })).trilha;
  assert.equal(openDetail.hasAccess, true);
  assert.equal(openDetail.lessons[0].locked, false);
  assert.equal(openDetail.lessons[0].youtube, 'dQw4w9WgXcQ');
  saberesAction(state, aluno, { action: 'trilha_lesson', id: prop.id, lessonId: openDetail.lessons[0].id, done: true });
  assert.equal(saberesView(state, aluno, new URLSearchParams({ id: prop.id })).trilha.doneCount, 1);

  // 6. Admin pode revogar acesso.
  saberesAction(state, admin, { action: 'trilha_access_set', id: prop.id, userId: aluno.id, grant: false });
  assert.equal(saberesView(state, aluno, new URLSearchParams({ id: prop.id })).trilha.hasAccess, false);
});

test('saberes-cursos: curso de línguas gratuito e recusa de proposta com motivo obrigatório', () => {
  const state = { accounts: [admin, prof, aluno], trilhas: [], trilhaProgress: {} };
  const lang = saberesAction(state, prof, {
    action: 'trilha_propose',
    title: 'Guarani Mbya Básico',
    summary: 'Primeiras palavras e saudações.',
    category: 'linguas',
    languageName: 'Guarani Mbya',
    accessMode: 'gratuito',
    lessons: [{ title: 'Saudações', text: 'Aguyjevete!' }]
  });
  // Recusar sem motivo dá 400.
  assert.throws(() => saberesAction(state, admin, { action: 'trilha_review', id: lang.id, decision: 'recusar', note: '' }), e => e.status === 400);
  saberesAction(state, admin, { action: 'trilha_review', id: lang.id, decision: 'recusar', note: 'Adicione referência da comunidade.' });
  const rec = saberesView(state, prof, new URLSearchParams({ id: lang.id })).trilha;
  assert.equal(rec.status, 'recusado');
  assert.equal(rec.reviewNote, 'Adicione referência da comunidade.');
  assert.equal(rec.languageName, 'Guarani Mbya');
});
