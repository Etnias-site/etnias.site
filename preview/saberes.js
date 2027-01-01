// Saberes & Cursos Online: trilhas, cursos técnicos, palestras e cursos de línguas.
// Leitura em GET /api/community?view=saberes (lista) e &id= (detalhe com aulas); ações trilha_* devolvem visão atualizada.
// Equipe publica direto, aprova/recusa propostas externas e libera/revoga matrículas. Instrutores externos propõem cursos.
(function () {
'use strict';
const S = window.OpyShared;
const root = document.getElementById('saberes-app');
if (!S || !root) return;
const { make, api, apiGet, toast, showError, emptyState, youtubeCard, linkified, readSlot, plural } = S;
let gen = 0;
let activeFilter = 'all';

const CATS = [
  ['all', 'Todos'],
  ['tecnico', 'Cursos Técnicos'],
  ['palestra', 'Palestras'],
  ['linguas', 'Cursos de Línguas'],
  ['trilha', 'Trilhas']
];
const CAT_LABELS = { trilha: 'Trilha', tecnico: 'Curso Técnico', palestra: 'Palestra', linguas: 'Curso de Línguas' };
const money = cents => {
  try { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(cents) || 0) / 100); }
  catch { return 'R$ ' + ((Number(cents) || 0) / 100).toFixed(2); }
};
const priceLabel = t => t.accessMode === 'pago' ? money(t.priceCents) : (t.accessMode === 'fechado' ? 'Por liberação' : 'Gratuito');
const own = el => { el.dataset.noI18n = ''; return el; };
const params = () => new URLSearchParams(location.search);
const href = q => location.pathname + (Object.keys(q).length ? '?' + new URLSearchParams(q) : '');
function go(q, replace) { history[replace ? 'replaceState' : 'pushState'](null, '', href(q)); show(); scrollTo(0, 0); }
function link(label, q, cls) { const a = make('a', label, cls); a.href = href(q); a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); go(q); }; return a; }
function action(label, fn, cls = 'preview-secondary') { const b = make('button', label, cls); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { showError(e.message); } finally { b.disabled = false; } }; return b; }
function progress(done, total) {
  const pct = total ? Math.round(done / total * 100) : 0;
  const bar = make('div', undefined, 'area-progress'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-valuenow', String(pct)); bar.setAttribute('aria-label', 'Progresso no curso');
  const fill = make('span'); fill.style.width = pct + '%'; bar.append(fill);
  const box = make('div', undefined, 'saber-progress'); box.append(bar, make('small', `${done} de ${plural(total, 'aula', 'aulas')} concluídas`)); return box;
}
const paragraphs = (text, cls) => { const box = own(make('div', undefined, cls)); for (const para of String(text || '').split(/\n{2,}/).filter(Boolean)) { const p = make('p'); p.append(linkified(para)); box.append(p); } return box; };

async function show() {
  const q = params(), mine = ++gen;
  const editId = q.get('editar') || '';
  const propId = q.get('propor') || '';
  const id = editId || propId || q.get('t') || '';
  try {
    const d = await apiGet({ view: 'saberes', ...(id && id !== 'nova' && id !== 'novo' ? { id } : {}) });
    if (mine !== gen) return;
    if (editId) {
      if (!d.staff) return go({}, true);
      root.replaceChildren(editor(d.trilha || null, 'trilha_save'));
    } else if (propId) {
      if (d.trilha && !d.staff && !d.trilha.own) return go({}, true);
      root.replaceChildren(editor(d.trilha || null, 'trilha_propose'));
    } else if (d.trilha && q.get('aula')) {
      root.replaceChildren(lesson(d.trilha, q.get('aula')));
    } else if (d.trilha) {
      root.replaceChildren(detail(d.trilha, d.staff));
    } else {
      root.replaceChildren(list(d));
    }
    document.title = (d.trilha ? d.trilha.title + ' · ' : '') + 'Saberes e Cursos · Etnias';
  } catch (e) {
    if (mine !== gen) return;
    if (e.status === 401) { location.replace('/entrar/?next=' + encodeURIComponent(location.pathname + location.search)); return; }
    root.replaceChildren(emptyState('Não foi possível abrir', e.message, [['Voltar para Saberes', location.pathname]]));
  }
}

function list(d) {
  const box = make('div', undefined, 'area-list');
  const head = make('header', undefined, 'area-head saber-head');
  head.append(make('p', 'Cursos técnicos, palestras, cursos de línguas e trilhas de conhecimento — gratuitos e pagos, com curadoria da administração do Etnias.', 'area-sub'));
  const headBtns = make('div', undefined, 'saber-head-actions');
  if (d.staff) headBtns.append(link('Criar curso / trilha', { editar: 'nova' }, 'opy-primary'));
  else headBtns.append(link('Propor curso ou palestra', { propor: 'novo' }, 'opy-primary'));
  head.append(headBtns);
  box.append(head);

  if (d.staff && (d.pendingCoursesCount > 0 || d.pendingAccessCount > 0)) {
    const alert = make('div', undefined, 'saber-admin-alert');
    const parts = [];
    if (d.pendingCoursesCount > 0) parts.push(`${plural(d.pendingCoursesCount, 'curso aguardando aprovação', 'cursos aguardando aprovação')}`);
    if (d.pendingAccessCount > 0) parts.push(`${plural(d.pendingAccessCount, 'pedido de matrícula pendente', 'pedidos de matrícula pendentes')}`);
    alert.append(make('strong', 'Curadoria de Saberes: ' + parts.join(' · ')));
    const bPend = make('button', 'Ver pendentes', 'preview-secondary');
    bPend.type = 'button';
    bPend.onclick = () => { activeFilter = 'pendente'; root.replaceChildren(list(d)); };
    alert.append(bPend);
    box.append(alert);
  }

  const tabs = make('div', undefined, 'saber-cats');
  tabs.setAttribute('role', 'tablist');
  const hasPending = d.trilhas.some(t => t.status !== 'aprovado' || (d.staff && t.pendingEnrollmentsCount > 0));
  const filterItems = [...CATS, ...(hasPending ? [['pendente', d.staff ? 'Pendentes' : 'Minhas propostas']] : [])];
  for (const [key, label] of filterItems) {
    const b = make('button', label, 'saber-cat-chip');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(activeFilter === key));
    b.onclick = () => { activeFilter = key; root.replaceChildren(list(d)); };
    tabs.append(b);
  }
  box.append(tabs);

  const items = d.trilhas.filter(t => {
    if (activeFilter === 'all') return t.status === 'aprovado' || t.own || d.staff;
    if (activeFilter === 'pendente') return t.status !== 'aprovado' || (d.staff && t.pendingEnrollmentsCount > 0);
    return (t.category || 'trilha') === activeFilter && (t.status === 'aprovado' || t.own || d.staff);
  });

  if (!items.length) {
    box.append(d.staff
      ? emptyState('Nenhum curso nesta categoria ainda', 'Crie um curso técnico, palestra, curso de línguas ou trilha.', [['Criar curso / trilha', () => go({ editar: 'nova' })]])
      : emptyState('Nenhum curso publicado nesta categoria ainda', 'Você pode propor um curso técnico, palestra ou curso de línguas para avaliação da administração do Etnias.', [['Propor curso ou palestra', () => go({ propor: 'novo' })]]));
    return box;
  }

  const grid = make('div', undefined, 'area-grid');
  for (const t of items) {
    const a = link('', { t: t.id }, 'area-card');
    const fig = make('div', undefined, 'area-card-cover');
    if (t.cover) { const img = make('img'); img.src = t.cover; img.alt = ''; img.loading = 'lazy'; fig.append(img); }
    else { fig.classList.add('is-empty'); fig.append(make('span', t.title.slice(0, 1).toLocaleUpperCase('pt-BR'), 'area-card-initial')); }
    const body = make('div', undefined, 'area-card-body');
    const badges = make('div', undefined, 'saber-badges');
    badges.append(make('span', t.categoryLabel || CAT_LABELS[t.category] || 'Trilha', 'saber-badge'));
    badges.append(make('span', priceLabel(t), 'saber-badge ' + (t.accessMode === 'pago' ? 'is-paid' : 'is-free')));
    if (t.status === 'pendente') badges.append(make('span', 'Em avaliação', 'saber-badge is-warn'));
    if (t.status === 'recusado') badges.append(make('span', 'Recusado', 'saber-badge is-danger'));
    if (d.staff && t.pendingEnrollmentsCount > 0) badges.append(make('span', `${t.pendingEnrollmentsCount} matrícula(s)`, 'saber-badge is-warn'));
    const metaParts = [t.languageName, t.povo, t.workloadHours ? `${t.workloadHours}h` : '', plural(t.lessonsCount, 'aula', 'aulas')].filter(Boolean);
    body.append(badges, make('small', metaParts.join(' · '), 'area-card-meta'), own(make('strong', t.title)), own(make('p', t.summary, 'area-card-excerpt')));
    if (t.started && t.hasAccess) body.append(progress(t.doneCount, t.lessonsCount));
    a.append(fig, body); grid.append(a);
  }
  box.append(grid);
  return box;
}

function detail(t, staff) {
  const box = make('article', undefined, 'area-detail saber-detail');
  box.append(link('← Saberes e Cursos', {}, 'area-back'));
  if (t.cover) { const img = make('img', undefined, 'area-cover'); img.src = t.cover; img.alt = ''; box.append(img); }
  const head = make('header', undefined, 'area-detail-head');
  const badges = make('div', undefined, 'saber-badges');
  badges.append(make('span', t.categoryLabel || 'Trilha', 'saber-badge'), make('span', priceLabel(t), 'saber-badge ' + (t.accessMode === 'pago' ? 'is-paid' : 'is-free')));
  if (t.status === 'pendente') badges.append(make('span', 'Aguardando aprovação do Admin', 'saber-badge is-warn'));
  if (t.status === 'recusado') badges.append(make('span', 'Proposta recusada', 'saber-badge is-danger'));
  head.append(badges, own(make('h1', t.title)));
  const facts = make('ul', undefined, 'area-facts');
  if (t.instructor) facts.append(own(make('li', 'Por ' + t.instructor)));
  if (t.languageName) facts.append(own(make('li', 'Língua: ' + t.languageName)));
  if (t.povo) facts.append(own(make('li', t.povo)));
  if (t.workloadHours) facts.append(make('li', `${t.workloadHours}h`));
  facts.append(make('li', plural(t.lessonsCount, 'aula', 'aulas')));
  head.append(facts);
  box.append(head);

  if (t.status === 'pendente') {
    box.append(make('p', 'Este curso está em avaliação pela administração do Etnias. Assim que aprovado, ficará visível para toda a rede.', 'saber-status-box is-warn'));
  } else if (t.status === 'recusado') {
    box.append(make('p', 'Proposta recusada pela administração.' + (t.reviewNote ? ' Motivo: ' + t.reviewNote : ''), 'saber-status-box is-danger'));
  }

  box.append(paragraphs(t.summary, 'area-body'));
  if (t.started && t.hasAccess) box.append(progress(t.doneCount, t.lessonsCount));

  const actions = make('div', undefined, 'area-actions');
  const finished = t.doneCount === t.lessonsCount;
  if (t.status === 'aprovado') {
    if (t.hasAccess) {
      if (!t.started) actions.append(action('Começar agora', async () => { const r = await api({ action: 'trilha_start', id: t.id }); go({ t: t.id, aula: r.trilha.nextLessonId }); }, 'opy-primary'));
      else if (!finished) actions.append(link('Continuar de onde parei', { t: t.id, aula: t.nextLessonId }, 'opy-primary'));
      else actions.append(make('p', 'Você concluiu todas as aulas.', 'saber-done'));
    } else if (t.enrollmentStatus === 'pendente') {
      actions.append(make('p', 'Solicitação enviada! Aguardando liberação da matrícula pela administração do Etnias.', 'saber-status-box is-warn'));
    } else {
      const lbl = t.accessMode === 'pago' ? `Solicitar matrícula (${money(t.priceCents)})` : 'Solicitar acesso';
      actions.append(action(lbl, async () => {
        await api({ action: 'trilha_enroll', id: t.id });
        toast('Solicitação enviada! A administração do Etnias vai analisar e liberar seu acesso.');
        show();
      }, 'opy-primary'));
    }
  }
  if (staff) {
    actions.append(link('Editar', { editar: t.id }, 'preview-secondary'));
    actions.append(action('Remover', async () => {
      if (!confirm('Remover "' + t.title + '"? As aulas e o progresso deixam de existir.')) return;
      await api({ action: 'trilha_delete', id: t.id });
      toast('Curso removido'); go({});
    }));
  } else if (t.own) {
    actions.append(link('Editar proposta', { propor: t.id }, 'preview-secondary'));
  }
  box.append(actions);

  // Painel de avaliação e liberação de acessos para a equipe do Etnias
  if (staff) {
    const adm = make('section', undefined, 'saber-admin-box');
    adm.append(make('h3', 'Administração do curso'));
    if (t.status !== 'aprovado') {
      const revRow = make('div', undefined, 'area-actions');
      revRow.append(action('Aprovar e publicar', async () => {
        await api({ action: 'trilha_review', id: t.id, decision: 'aprovar' });
        toast('Curso aprovado e publicado!'); show();
      }, 'opy-primary'));
      revRow.append(action('Recusar proposta', async () => {
        const note = prompt('Informe o motivo da recusa para orientar o instrutor:');
        if (!note || !note.trim()) return;
        await api({ action: 'trilha_review', id: t.id, decision: 'recusar', note: note.trim() });
        toast('Proposta recusada.'); show();
      }));
      adm.append(revRow);
    }
    if (t.accessMode !== 'gratuito' || (t.enrollments || []).length) {
      adm.append(make('h4', 'Matrículas e liberação de acesso'));
      const grantForm = make('form', undefined, 'saber-grant-form');
      const inp = make('input'); inp.placeholder = 'Liberar acesso por @usuário…'; inp.maxLength = 60; inp.required = true;
      const gBtn = make('button', 'Liberar acesso', 'opy-primary'); gBtn.type = 'submit';
      grantForm.append(inp, gBtn);
      grantForm.onsubmit = async e => {
        e.preventDefault(); gBtn.disabled = true;
        try {
          await api({ action: 'trilha_access_set', id: t.id, username: inp.value.trim(), grant: true });
          toast('Acesso liberado!'); inp.value = ''; show();
        } catch (err) { showError(err.message); }
        finally { gBtn.disabled = false; }
      };
      adm.append(grantForm);
      const listEl = make('ul', undefined, 'saber-enroll-list');
      for (const en of (t.enrollments || [])) {
        const li = make('li');
        li.append(make('span', `${en.name}${en.username ? ' (@' + en.username + ')' : ''} · ${en.status === 'ativo' ? 'Ativo' : 'Pendente'}`));
        if (en.status !== 'ativo') {
          li.append(action('Liberar', async () => { await api({ action: 'trilha_access_set', id: t.id, userId: en.userId, grant: true }); toast('Matrícula liberada!'); show(); }, 'opy-primary'));
        } else {
          li.append(action('Revogar', async () => { await api({ action: 'trilha_access_set', id: t.id, userId: en.userId, grant: false }); toast('Acesso revogado.'); show(); }));
        }
        listEl.append(li);
      }
      if (!listEl.children.length) listEl.append(make('li', 'Nenhuma matrícula registrada ainda.'));
      adm.append(listEl);
    }
    box.append(adm);
  }

  const ol = make('ol', undefined, 'saber-lessons'); ol.setAttribute('aria-label', 'Aulas do curso');
  t.lessons.forEach((l, i) => {
    const li = make('li', undefined, l.done ? 'is-done' : (l.locked ? 'is-locked' : ''));
    if (l.locked) {
      const row = make('div', undefined, 'saber-lesson-locked');
      row.append(make('span', '🔒', 'saber-lesson-mark'), own(make('span', l.title)));
      li.append(row);
    } else {
      const a = link('', { t: t.id, aula: l.id });
      a.append(make('span', l.done ? '✓' : String(i + 1), 'saber-lesson-mark'), own(make('span', l.title)));
      if (l.done) a.setAttribute('aria-label', l.title + ' (concluída)');
      li.append(a);
    }
    ol.append(li);
  });
  box.append(ol);
  return box;
}

function lesson(t, lessonId) {
  if (!t.hasAccess) return emptyState('Acesso restrito', 'Solicite a matrícula neste curso para acessar as aulas.', [['Voltar ao curso', href({ t: t.id })]]);
  const i = t.lessons.findIndex(l => l.id === lessonId);
  if (i < 0) return emptyState('Aula não encontrada', 'O curso pode ter sido reorganizado.', [['Ver o curso', href({ t: t.id })]]);
  const l = t.lessons[i];
  const box = make('article', undefined, 'area-detail saber-lesson');
  box.append(own(link('← ' + t.title, { t: t.id }, 'area-back')));
  const head = make('header', undefined, 'area-detail-head'); head.append(make('small', `Aula ${i + 1} de ${t.lessons.length}`, 'area-card-meta'), own(make('h1', l.title))); box.append(head);
  if (l.youtube) box.append(youtubeCard(l.youtube, t.title));
  if (l.text) box.append(paragraphs(l.text, 'area-body'));
  const actions = make('div', undefined, 'area-actions');
  const mark = action(l.done ? '✓ Aula concluída' : 'Marcar como concluída', async () => {
    const r = await api({ action: 'trilha_lesson', id: t.id, lessonId: l.id, done: !l.done });
    const next = t.lessons[i + 1];
    if (!l.done && next) { toast('Aula concluída'); go({ t: t.id, aula: next.id }); return; }
    if (!l.done && r.trilha.doneCount === r.trilha.lessonsCount) { toast('Curso concluído!'); go({ t: t.id }); return; }
    go({ t: t.id, aula: l.id }, true);
  }, l.done ? 'preview-secondary' : 'opy-primary');
  mark.setAttribute('aria-pressed', String(l.done)); actions.append(mark);
  if (i > 0) actions.append(link('← Aula anterior', { t: t.id, aula: t.lessons[i - 1].id }, 'preview-secondary'));
  if (t.lessons[i + 1]) actions.append(link('Próxima aula →', { t: t.id, aula: t.lessons[i + 1].id }, 'preview-secondary'));
  box.append(actions, progress(t.doneCount, t.lessonsCount));
  return box;
}

// Formulário da equipe (trilha_save) ou de instrutores externos (trilha_propose -> vai para avaliação do Admin).
function editor(t, modeAction) {
  const isProposal = modeAction === 'trilha_propose';
  const f = make('form', undefined, 'area-detail set-verify saber-form');
  f.append(
    t ? own(link('← ' + t.title, { t: t.id }, 'area-back')) : link('← Saberes e Cursos', {}, 'area-back'),
    make('h2', isProposal ? (t ? 'Editar proposta de curso' : 'Propor curso ou palestra') : (t ? 'Editar curso / trilha' : 'Criar curso / trilha'))
  );
  if (isProposal) {
    f.append(make('p', 'Seu curso ou palestra passará pela avaliação da administração do Etnias antes de ficar visível para a rede.', 'saber-status-box is-warn'));
  }

  const field = (label, value, max, multiline, required = true) => { const l = make('label', label); const i = make(multiline ? 'textarea' : 'input'); i.value = value || ''; i.maxLength = max; i.required = required; if (multiline) i.rows = multiline; l.append(i); return [l, i]; };
  const [lt, title] = field('Título do curso, palestra ou trilha', t?.title, 120);
  const [ls, summary] = field('Resumo e objetivos', t?.summary, 600, 3);

  const catLabel = make('label', 'Categoria');
  const catSel = make('select');
  for (const [k, v] of [['tecnico', 'Curso Técnico'], ['palestra', 'Palestra'], ['linguas', 'Curso de Línguas'], ['trilha', 'Trilha de Saberes']]) {
    const opt = new Option(v, k);
    if ((t?.category || 'tecnico') === k) opt.selected = true;
    catSel.append(opt);
  }
  catLabel.append(catSel);

  const accLabel = make('label', 'Tipo de acesso');
  const accSel = make('select');
  for (const [k, v] of [['gratuito', 'Gratuito'], ['pago', 'Pago (R$)'], ['fechado', 'Fechado (liberação pelo Admin)']]) {
    const opt = new Option(v, k);
    if ((t?.accessMode || 'gratuito') === k) opt.selected = true;
    accSel.append(opt);
  }
  accLabel.append(accSel);

  const priceLabelEl = make('label', 'Valor em R$ (ex.: 49.90)');
  const priceInp = make('input'); priceInp.type = 'number'; priceInp.step = '0.01'; priceInp.min = '1'; priceInp.max = '100000';
  priceInp.value = t?.priceCents ? (t.priceCents / 100).toFixed(2) : '';
  priceLabelEl.append(priceInp);
  const syncPrice = () => { priceLabelEl.hidden = accSel.value !== 'pago'; priceInp.required = accSel.value === 'pago'; };
  accSel.onchange = syncPrice; syncPrice();

  const [li, instructor] = field('Instrutor(a) ou instituição (opcional)', t?.instructor, 100, 0, false);
  const [ll, languageName] = field('Língua ensinada (para cursos de línguas)', t?.languageName, 60, 0, false);
  const syncLang = () => { ll.hidden = catSel.value !== 'linguas'; };
  catSel.onchange = syncLang; syncLang();

  const [lp, povo] = field('Povo ou tema (opcional)', t?.povo, 80, 0, false);
  const wlLabel = make('label', 'Carga horária em horas (opcional)');
  const wlInp = make('input'); wlInp.type = 'number'; wlInp.step = '0.5'; wlInp.min = '0'; wlInp.max = '2000';
  wlInp.value = t?.workloadHours ? String(t.workloadHours) : '';
  wlLabel.append(wlInp);

  f.append(lt, ls, catLabel, ll, accLabel, priceLabelEl, li, lp, wlLabel);

  let cover, coverState = t?.cover ? 'keep' : 'none';
  const coverBox = make('div', undefined, 'saber-cover-field');
  const coverInput = make('input'); coverInput.type = 'file'; coverInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
  const coverLabel = make('label', 'Capa (foto opcional)'); coverLabel.append(coverInput);
  const paintCover = () => {
    coverBox.replaceChildren(coverLabel);
    const src = coverState === 'new' ? cover.data : coverState === 'keep' ? t.cover : '';
    if (src) {
      const img = make('img', undefined, 'saber-cover-preview'); img.src = src; img.alt = 'Prévia da capa';
      coverBox.append(img, action('Remover capa', async () => { cover = null; coverState = t?.cover ? 'removed' : 'none'; coverInput.value = ''; paintCover(); }));
    }
  };
  coverInput.onchange = async () => {
    try {
      cover = await readSlot(coverInput.files[0], 900 * 1024);
      if (cover && !/^data:image\/(png|jpeg|gif|webp);/.test(cover.data)) throw Error('A capa precisa ser PNG, JPG, GIF ou WebP.');
      coverState = cover ? 'new' : coverState; paintCover();
    } catch (e) { showError(e.message); coverInput.value = ''; }
  };
  paintCover(); f.append(coverBox);

  const lessons = (t?.lessons || [{}]).map(l => ({ id: l.id, title: l.title || '', video: l.video || '', text: l.text || '' }));
  const listEl = make('ol', undefined, 'saber-edit-lessons');
  const paint = () => {
    listEl.replaceChildren(...lessons.map((l, i) => {
      const liEl = make('li'); const fs = make('fieldset'); fs.append(make('legend', 'Aula ' + (i + 1)));
      const [a, ti] = field('Título da aula', l.title, 120); ti.oninput = () => { l.title = ti.value; };
      const [b, vi] = field('Vídeo do YouTube (link opcional)', l.video, 300, 0, false); vi.type = 'url'; vi.placeholder = 'https://youtu.be/…'; vi.oninput = () => { l.video = vi.value; };
      const [c, te] = field('Texto / material da aula', l.text, 8000, 5, false); te.oninput = () => { l.text = te.value; };
      const tools = make('div', undefined, 'area-actions');
      const move = (to, label) => { const btn = make('button', label, 'preview-secondary'); btn.type = 'button'; btn.onclick = () => { lessons.splice(to, 0, lessons.splice(i, 1)[0]); paint(); listEl.children[to]?.querySelector('input')?.focus(); }; tools.append(btn); };
      if (i > 0) move(i - 1, '↑ Subir');
      if (i < lessons.length - 1) move(i + 1, '↓ Descer');
      if (lessons.length > 1) { const rm = make('button', 'Remover aula', 'preview-secondary'); rm.type = 'button'; rm.onclick = () => { lessons.splice(i, 1); paint(); }; tools.append(rm); }
      fs.append(a, b, c, tools); liEl.append(fs); return liEl;
    }));
  };
  paint();
  const add = make('button', '+ Adicionar aula', 'preview-secondary'); add.type = 'button';
  add.onclick = () => { if (lessons.length >= 30) { showError('Um curso tem até 30 aulas.'); return; } lessons.push({ title: '', video: '', text: '' }); paint(); listEl.lastElementChild?.querySelector('input')?.focus(); };
  f.append(make('h3', 'Aulas'), listEl, add);
  f.append(make('p', 'Publique só conteúdo autorizado pela comunidade ou de autoria própria.', 'area-note'));
  const save = make('button', isProposal ? 'Enviar para avaliação do Admin' : (t ? 'Salvar alterações' : 'Publicar curso'), 'opy-primary'); save.type = 'submit';
  const status = make('p', '', 'area-note'); status.setAttribute('role', 'status');
  f.append(save, status);
  f.onsubmit = async e => {
    e.preventDefault(); save.disabled = true; status.textContent = 'Salvando…';
    try {
      const body = {
        action: modeAction,
        title: title.value,
        summary: summary.value,
        category: catSel.value,
        accessMode: accSel.value,
        price: accSel.value === 'pago' ? Number(priceInp.value) : 0,
        instructor: instructor.value,
        languageName: catSel.value === 'linguas' ? languageName.value : '',
        povo: povo.value,
        workloadHours: wlInp.value ? Number(wlInp.value) : 0,
        lessons
      };
      if (t) body.id = t.id;
      if (coverState === 'new') body.cover = { name: cover.name, data: cover.data };
      if (coverState === 'removed') body.cover = null;
      const r = await api(body);
      toast(isProposal ? 'Proposta enviada! A administração do Etnias vai avaliar.' : (t ? 'Curso atualizado' : 'Curso publicado'));
      go({ t: r.trilha.id });
    } catch (err) { status.textContent = err.message; showError(err.message); }
    finally { save.disabled = false; }
  };
  return f;
}

window.addEventListener('popstate', show);
show();
})();
