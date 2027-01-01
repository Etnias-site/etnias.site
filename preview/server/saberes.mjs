// Saberes & Cursos Online: trilhas, cursos técnicos, palestras e cursos de línguas.
// - Equipe (admin/moderador): publica/edita/remove diretamente (trilha_save/trilha_delete), aprova/recusa propostas
//   de instrutores externos (trilha_review) e libera/revoga matrículas manualmente (trilha_access_set).
// - Instrutores externos: propõem cursos/palestras (trilha_propose) que ficam pendentes até aprovação do Admin.
// - Participantes: acompanham cursos gratuitos imediatamente ou solicitam acesso em cursos pagos/fechados (trilha_enroll).
import { randomUUID } from 'node:crypto';

export const saberesActions = [
  'trilha_save',
  'trilha_propose',
  'trilha_review',
  'trilha_enroll',
  'trilha_access_set',
  'trilha_delete',
  'trilha_start',
  'trilha_lesson'
];

export const SABERES_CATEGORIES = Object.freeze({
  trilha: 'Trilha',
  tecnico: 'Curso Técnico',
  palestra: 'Palestra',
  linguas: 'Curso de Línguas'
});

export const SABERES_ACCESS_MODES = Object.freeze({
  gratuito: 'Gratuito',
  pago: 'Pago',
  fechado: 'Por liberação'
});

const MAX_TRILHAS = 200, MAX_LESSONS = 30;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, label, required = true) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (typeof value !== 'string' && value != null) fail(400, `Confira o campo ${label}.`);
  if (required && !v) fail(400, `Preencha o campo ${label}.`);
  if (v.length > max) fail(400, `O campo ${label} aceita até ${max} caracteres.`);
  return v;
}
// Mesmas regras do cartão de YouTube do feed: youtu.be, youtube.com (watch, shorts, embed, live) e youtube-nocookie.
export function youtubeIdOf(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let u; try { u = new URL(raw); } catch { fail(400, 'Cole o link completo do vídeo no YouTube.'); }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || '';
    const parts = u.pathname.split('/').filter(Boolean);
    if (!id && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) id = parts[1] || '';
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) fail(400, 'O vídeo da aula precisa ser um link do YouTube.');
  return id;
}

const isStaff = me => me?.role === 'admin' || me?.role === 'moderator';
const listOf = state => (state.trilhas ||= []);
const statusOf = t => t?.status || 'aprovado';
const categoryOf = t => (Object.hasOwn(SABERES_CATEGORIES, t?.category) ? t.category : 'trilha');
const accessModeOf = t => (Object.hasOwn(SABERES_ACCESS_MODES, t?.accessMode) ? t.accessMode : 'gratuito');
const progressOf = (state, me, id) => state.trilhaProgress?.[me.id]?.[id] || null;

function canSeeTrilha(t, me) {
  if (!t) return false;
  if (statusOf(t) === 'aprovado') return true;
  return isStaff(me) || t.authorId === me?.id;
}

function hasAccessToLessons(t, me) {
  if (!t || !me) return false;
  if (isStaff(me) || t.authorId === me.id) return true;
  const mode = accessModeOf(t);
  if (mode === 'gratuito') return true;
  return t.enrollments?.[me.id]?.status === 'ativo';
}

function findTrilha(state, id, me = null) {
  const t = typeof id === 'string' && listOf(state).find(x => x.id === id);
  if (!t) fail(404, 'Curso ou trilha não encontrado.');
  if (me && !canSeeTrilha(t, me)) fail(404, 'Curso ou trilha não encontrado.');
  return t;
}

function lessonsOf(value, previous = []) {
  if (!Array.isArray(value) || !value.length) fail(400, 'Adicione pelo menos uma aula à trilha.');
  if (value.length > MAX_LESSONS) fail(400, `Uma trilha tem até ${MAX_LESSONS} aulas.`);
  const known = new Set(previous.map(l => l.id));
  return value.map((l, i) => {
    if (!l || typeof l !== 'object') fail(400, 'Confira as aulas da trilha.');
    const n = i + 1;
    return {
      id: typeof l.id === 'string' && known.has(l.id) ? l.id : randomUUID(),
      title: text(l.title, 120, `título da aula ${n}`),
      text: text(l.text ?? '', 8000, `texto da aula ${n}`, false),
      youtube: youtubeIdOf(l.video)
    };
  });
}

function courseMetaOf(body) {
  const rawCat = typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'trilha';
  const category = Object.hasOwn(SABERES_CATEGORIES, rawCat) ? rawCat : 'trilha';
  const rawAccess = typeof body.accessMode === 'string' ? body.accessMode.trim().toLowerCase() : 'gratuito';
  const accessMode = Object.hasOwn(SABERES_ACCESS_MODES, rawAccess) ? rawAccess : 'gratuito';
  let priceCents = 0;
  if (accessMode === 'pago') {
    const rawPrice = body.priceCents !== undefined ? Number(body.priceCents) : Math.round(Number(body.price || 0) * 100);
    if (!Number.isFinite(rawPrice) || rawPrice < 100 || rawPrice > 10_000_000) {
      fail(400, 'Informe um valor válido em reais para curso pago (mínimo R$ 1,00).');
    }
    priceCents = Math.round(rawPrice);
  }
  const instructor = text(body.instructor ?? '', 100, 'instrutor(a) ou instituição', false);
  const languageName = text(body.languageName ?? '', 60, 'língua do curso', false);
  const workloadRaw = body.workloadHours === '' || body.workloadHours == null ? 0 : Number(body.workloadHours);
  const workloadHours = Number.isFinite(workloadRaw) && workloadRaw > 0 ? Math.min(2000, Math.round(workloadRaw * 10) / 10) : 0;
  return { category, accessMode, priceCents, instructor, languageName, workloadHours };
}

function projectEnrollments(t, state) {
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  return Object.entries(t.enrollments || {})
    .map(([userId, e]) => {
      const acc = accountsById.get(userId);
      return {
        userId,
        name: acc?.name || e.name || 'Participante',
        username: acc?.username || '',
        status: e.status || 'pendente',
        at: e.at || 0,
        note: e.note || ''
      };
    })
    .sort((a, b) => (a.status === 'pendente' ? -1 : 1) - (b.status === 'pendente' ? -1 : 1) || b.at - a.at);
}

// Progresso só conta aulas que ainda existem (a equipe pode ter editado a trilha).
function project(t, me, state, full) {
  const p = progressOf(state, me, t.id), ids = new Set(t.lessons.map(l => l.id));
  const done = (p?.done || []).filter(id => ids.has(id));
  const next = t.lessons.find(l => !done.includes(l.id));
  const category = categoryOf(t);
  const accessMode = accessModeOf(t);
  const status = statusOf(t);
  const hasAccess = hasAccessToLessons(t, me);
  const myEnroll = t.enrollments?.[me.id] || null;
  const enrollmentsCount = Object.values(t.enrollments || {}).filter(e => e.status === 'ativo').length;
  const pendingEnrollmentsCount = Object.values(t.enrollments || {}).filter(e => e.status === 'pendente').length;

  const base = {
    id: t.id,
    title: t.title,
    summary: t.summary,
    povo: t.povo,
    cover: t.cover ? `/api/media?id=${t.cover.id}` : '',
    category,
    categoryLabel: SABERES_CATEGORIES[category],
    accessMode,
    accessLabel: SABERES_ACCESS_MODES[accessMode],
    priceCents: accessMode === 'pago' ? Number(t.priceCents || 0) : 0,
    instructor: t.instructor || t.author || '',
    languageName: t.languageName || '',
    workloadHours: Number(t.workloadHours || 0),
    status,
    reviewNote: t.reviewNote || '',
    own: t.authorId === me.id,
    hasAccess,
    enrollmentStatus: myEnroll?.status || (hasAccess ? 'ativo' : ''),
    enrollmentsCount,
    ...(isStaff(me) || t.authorId === me.id ? { pendingEnrollmentsCount } : {}),
    lessonsCount: t.lessons.length,
    doneCount: done.length,
    started: !!p,
    nextLessonId: (p?.last && ids.has(p.last) && !done.includes(p.last) ? p.last : next?.id) || '',
    updatedAt: t.updatedAt
  };
  if (!full) return base;
  return {
    ...base,
    author: t.author,
    ...(isStaff(me) || t.authorId === me.id ? { enrollments: projectEnrollments(t, state) } : {}),
    lessons: t.lessons.map(l => ({
      id: l.id,
      title: l.title,
      locked: !hasAccess,
      text: hasAccess ? l.text : '',
      youtube: hasAccess ? l.youtube : '',
      video: hasAccess && l.youtube ? `https://www.youtube.com/watch?v=${l.youtube}` : '',
      done: done.includes(l.id)
    }))
  };
}

export function saberesSummaryForAdmin(state) {
  const all = listOf(state);
  const pendingCourses = all.filter(t => statusOf(t) === 'pendente').length;
  const pendingAccess = all.reduce(
    (sum, t) => sum + Object.values(t.enrollments || {}).filter(e => e.status === 'pendente').length,
    0
  );
  return { total: all.length, pendingCourses, pendingAccess };
}

export function saberesView(state, me, params = new URLSearchParams()) {
  const id = String(params.get('id') || '');
  const staff = isStaff(me);
  if (id) return { staff, trilha: project(findTrilha(state, id, me), me, state, true) };
  const cat = String(params.get('category') || '').trim().toLowerCase();
  const visible = listOf(state).filter(t => canSeeTrilha(t, me) && (!cat || categoryOf(t) === cat));
  const summary = staff ? saberesSummaryForAdmin(state) : null;
  return {
    staff,
    categories: Object.entries(SABERES_CATEGORIES).map(([key, label]) => ({ key, label })),
    ...(summary ? { pendingCoursesCount: summary.pendingCourses, pendingAccessCount: summary.pendingAccess } : {}),
    trilhas: visible.map(t => project(t, me, state, false))
  };
}

// Capa de trilha é visível para quem está na rede, como as fotos de perfil.
export const saberMedia = (state, id) => listOf(state).find(t => t.cover?.id === id)?.cover || null;

// upload: capa nova já validada e salva por community.mjs. Devolve o id para a resposta e as mídias a apagar.
export function saberesAction(state, me, body, upload) {
  const removedIds = [];

  if (body.action === 'trilha_save' || body.action === 'trilha_delete' || body.action === 'trilha_review' || body.action === 'trilha_access_set') {
    if (!isStaff(me)) fail(403, 'Somente a equipe do Etnias pode executar esta ação em Saberes.');
  }

  if (body.action === 'trilha_save') {
    const editing = body.id ? findTrilha(state, body.id) : null;
    if (!editing && listOf(state).length >= MAX_TRILHAS) fail(409, 'Limite de trilhas atingido neste servidor.');
    const fields = {
      title: text(body.title, 120, 'título'),
      summary: text(body.summary, 600, 'resumo'),
      povo: text(body.povo ?? '', 80, 'povo ou tema', false),
      ...courseMetaOf(body),
      lessons: lessonsOf(body.lessons, editing?.lessons)
    };
    const now = Date.now();
    if (editing) {
      if (upload || body.cover === null) { if (editing.cover) removedIds.push(editing.cover.id); delete editing.cover; }
      Object.assign(editing, fields, { updatedAt: now }, upload ? { cover: { id: upload.id, kind: upload.kind, name: upload.name } } : {});
      return { id: editing.id, removedIds };
    }
    const t = {
      id: randomUUID(),
      ...fields,
      status: 'aprovado',
      authorId: me.id,
      author: me.name,
      enrollments: {},
      createdAt: now,
      updatedAt: now,
      ...(upload ? { cover: { id: upload.id, kind: upload.kind, name: upload.name } } : {})
    };
    listOf(state).unshift(t);
    return { id: t.id, removedIds };
  }

  // Proposta de curso/palestra por instrutor externo: entra como 'pendente' até avaliação da administração.
  if (body.action === 'trilha_propose') {
    const editing = body.id ? findTrilha(state, body.id, me) : null;
    if (editing && editing.authorId !== me.id && !isStaff(me)) fail(403, 'Você só pode editar cursos propostos por você.');
    if (!editing && listOf(state).length >= MAX_TRILHAS) fail(409, 'Limite de cursos atingido neste servidor.');
    const fields = {
      title: text(body.title, 120, 'título'),
      summary: text(body.summary, 600, 'resumo'),
      povo: text(body.povo ?? '', 80, 'povo ou tema', false),
      ...courseMetaOf(body),
      lessons: lessonsOf(body.lessons, editing?.lessons)
    };
    const now = Date.now();
    if (editing) {
      if (upload || body.cover === null) { if (editing.cover) removedIds.push(editing.cover.id); delete editing.cover; }
      Object.assign(
        editing,
        fields,
        { status: isStaff(me) ? statusOf(editing) : 'pendente', reviewNote: '', updatedAt: now },
        upload ? { cover: { id: upload.id, kind: upload.kind, name: upload.name } } : {}
      );
      return { id: editing.id, removedIds };
    }
    const t = {
      id: randomUUID(),
      ...fields,
      status: isStaff(me) ? 'aprovado' : 'pendente',
      reviewNote: '',
      authorId: me.id,
      author: me.name,
      enrollments: {},
      createdAt: now,
      updatedAt: now,
      ...(upload ? { cover: { id: upload.id, kind: upload.kind, name: upload.name } } : {})
    };
    listOf(state).unshift(t);
    return { id: t.id, removedIds };
  }

  const t = findTrilha(state, body.id, me);

  if (body.action === 'trilha_review') {
    const decision = String(body.decision || '').trim().toLowerCase();
    if (!['aprovar', 'recusar'].includes(decision)) fail(400, 'Escolha aprovar ou recusar.');
    const note = text(body.note ?? '', 400, 'observação', false);
    if (decision === 'recusar' && !note) fail(400, 'Informe o motivo da recusa para orientar o instrutor.');
    t.status = decision === 'aprovar' ? 'aprovado' : 'recusado';
    t.reviewNote = note;
    t.reviewedBy = me.id;
    t.reviewedAt = Date.now();
    t.updatedAt = Date.now();
    return { id: t.id, removedIds };
  }

  if (body.action === 'trilha_access_set') {
    const rawTarget = String(body.userId || body.username || '').trim();
    if (!rawTarget) fail(400, 'Informe o usuário para liberar ou revogar acesso.');
    const cleanUser = rawTarget.replace(/^@/, '').toLowerCase();
    const target = (state.accounts || []).find(a => a.id === rawTarget || String(a.username || '').toLowerCase() === cleanUser);
    if (!target) fail(404, 'Conta não encontrada.');
    t.enrollments ||= {};
    if (body.grant === false) {
      delete t.enrollments[target.id];
    } else {
      t.enrollments[target.id] = {
        status: 'ativo',
        at: Date.now(),
        by: me.id,
        name: target.name,
        note: text(body.note ?? '', 200, 'observação', false)
      };
    }
    return { id: t.id, removedIds };
  }

  if (body.action === 'trilha_enroll') {
    if (statusOf(t) !== 'aprovado') fail(409, 'Este curso ainda está em avaliação pela administração.');
    t.enrollments ||= {};
    if (accessModeOf(t) === 'gratuito') {
      t.enrollments[me.id] = { status: 'ativo', at: Date.now(), by: me.id, name: me.name };
      state.trilhaProgress ||= {};
      const mine = (state.trilhaProgress[me.id] ||= {});
      mine[t.id] ||= { startedAt: Date.now(), done: [], last: t.lessons[0]?.id || '' };
    } else if (t.enrollments[me.id]?.status !== 'ativo') {
      t.enrollments[me.id] = {
        status: 'pendente',
        at: Date.now(),
        by: me.id,
        name: me.name,
        note: text(body.note ?? '', 200, 'mensagem', false)
      };
    }
    return { id: t.id, removedIds };
  }

  if (body.action === 'trilha_delete') {
    state.trilhas = listOf(state).filter(x => x !== t);
    for (const p of Object.values(state.trilhaProgress || {})) delete p[t.id];
    if (t.cover) removedIds.push(t.cover.id);
    return { id: '', removedIds };
  }

  if (!hasAccessToLessons(t, me)) {
    fail(403, 'Este curso requer matrícula liberada pela administração do Etnias antes de acessar as aulas.');
  }

  state.trilhaProgress ||= {};
  const mine = (state.trilhaProgress[me.id] ||= {});
  const p = (mine[t.id] ||= { startedAt: Date.now(), done: [], last: t.lessons[0]?.id || '' });
  if (body.action === 'trilha_lesson') {
    const lesson = t.lessons.find(l => l.id === body.lessonId);
    if (!lesson) fail(404, 'Aula não encontrada.');
    if (typeof body.done !== 'boolean') fail(400, 'Informe se a aula foi concluída.');
    p.done = body.done ? [...new Set([...p.done, lesson.id])] : p.done.filter(id => id !== lesson.id);
    p.last = lesson.id;
  }
  return { id: t.id, removedIds };
}
