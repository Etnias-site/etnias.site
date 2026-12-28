/* Etnias · Guardião da Floresta — Módulo BIOMAS (v1.0)
   Painel de Indicadores Ambientais (§11), Inventário de Fauna & Flora,
   Diagnóstico em 5 níveis, Proteção de Coordenadas Sensíveis e Soberania de Dados. */
(() => {
'use strict';

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};

const fmtDate = ts => {
  if (!ts) return '—';
  try { return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  catch { return '—'; }
};

let subTab = 'fauna'; // 'fauna' | 'flora' | 'diagnostico' | 'registrar'
let filterBioma = '';
let filterUf = '';
let filterTerra = '';
let filterQ = '';
let cache = null;

async function fetchBiomas() {
  const sp = new URLSearchParams({ view: 'biomas' });
  if (filterBioma) sp.set('bioma', filterBioma);
  if (filterUf) sp.set('uf', filterUf);
  if (filterTerra) sp.set('terraId', filterTerra);
  if (filterQ) sp.set('q', filterQ);
  const r = await fetch('/api/community?' + sp.toString(), { credentials: 'same-origin', cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Não foi possível carregar o módulo BIOMAS.');
  cache = j;
  return j;
}

async function postBiomas(body) {
  const r = await fetch('/api/community', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Não foi possível salvar no BIOMAS.');
  if (j.biomas) cache = j.biomas;
  return j;
}

function render(host, ctx = {}) {
  const toast = ctx.toast || (msg => alert(msg));
  const go = ctx.go || (() => {});
  const terras = ctx.data?.terras || [];
  const povos = ctx.data?.povos || [];
  const organizacoes = ctx.data?.organizacoes || [];

  const wrap = el('div', undefined, 'bio-wrap');
  const head = el('div', undefined, 'bio-head');
  const backB = el('button', '← Voltar', 'bio-back');
  backB.type = 'button';
  backB.onclick = () => go('mapa');
  const titleBox = el('div', undefined, 'bio-head-txt');
  titleBox.append(
    el('strong', '🌿 BIOMAS · INTELIGÊNCIA DA BIODIVERSIDADE'),
    el('span', 'Conhecer para proteger · Identificar para recuperar · Monitorar para preservar')
  );
  head.append(backB, titleBox);

  const body = el('div', undefined, 'bio-body');
  body.append(el('p', 'Carregando indicadores ambientais e inventário de biodiversidade…', 'bio-loading'));
  wrap.append(head, body);
  host.replaceChildren(wrap);

  const paint = d => {
    body.replaceChildren();
    const ind = d.indicadores || {};

    // 1. PAINEL DE INDICADORES AMBIENTAIS (§11)
    const indSec = el('section', undefined, 'bio-sec bio-ind-sec');
    const indHead = el('div', undefined, 'bio-sec-head');
    indHead.append(
      el('h3', '📊 Painel de Indicadores Ambientais'),
      el('small', `Atualizado em ${fmtDate(ind.atualizadoEm)}`, 'bio-updated')
    );

    // Filtros do Painel (Bioma · UF · Território)
    const fRow = el('div', undefined, 'bio-filter-row');
    const sBioma = el('select', undefined, 'bio-sel');
    sBioma.setAttribute('aria-label', 'Filtrar por bioma');
    sBioma.append(new Option('Todos os biomas', ''));
    (d.biomas || []).forEach(b => sBioma.append(new Option(`${b.emoji} ${b.nome}`, b.id)));
    sBioma.value = filterBioma;
    sBioma.onchange = () => { filterBioma = sBioma.value; reload(); };

    const sUf = el('select', undefined, 'bio-sel');
    sUf.setAttribute('aria-label', 'Filtrar por estado (UF)');
    sUf.append(new Option('Todos os estados (UF)', ''));
    ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO']
      .forEach(u => sUf.append(new Option(u, u)));
    sUf.value = filterUf;
    sUf.onchange = () => { filterUf = sUf.value; reload(); };

    const sTerra = el('select', undefined, 'bio-sel');
    sTerra.setAttribute('aria-label', 'Filtrar por território indígena');
    sTerra.append(new Option('Todos os territórios', ''));
    terras.forEach(t => sTerra.append(new Option(t.nome, t.id)));
    sTerra.value = filterTerra;
    sTerra.onchange = () => { filterTerra = sTerra.value; reload(); };

    fRow.append(sBioma, sUf, sTerra);

    // Grade de 10 Indicadores (§11)
    const kpiGrid = el('div', undefined, 'bio-kpi-grid');
    [
      ['🧬', ind.totalEspeciesCatalogadas || 0, 'Total de espécies catalogadas', 'is-main'],
      ['🐾', ind.animaisRegistrados || 0, 'Animais registrados (Fauna)', 'is-fauna'],
      ['🌳', ind.plantasCatalogadas || 0, 'Plantas catalogadas (Flora)', 'is-flora'],
      ['🚨', ind.especiesAmeacadas || 0, 'Espécies ameaçadas / raras', 'is-danger'],
      ['⚠️', ind.especiesInvasoras || 0, 'Espécies invasoras', 'is-warn'],
      ['⏳', ind.registrosSemConfirmacao || 0, 'Registros sem confirmação', 'is-muted'],
      ['👁️', ind.especiesSemObservacoesRecentes || 0, 'Sem observações recentes', 'is-warn'],
      ['🔥', ind.areasDegradadas || 0, 'Áreas degradadas', 'is-danger'],
      ['🛡️', ind.areasPreservadas || 0, 'Áreas preservadas (TIs)', 'is-ok'],
      ['🌱', ind.areasEmRecuperacao || 0, 'Áreas em recuperação', 'is-ok'],
    ].forEach(([em, val, lbl, tone]) => {
      const c = el('div', undefined, 'bio-kpi ' + tone);
      c.append(el('span', em, 'bio-kpi-em'), el('strong', String(val)), el('small', lbl));
      kpiGrid.append(c);
    });

    // Barra rápida dos 6 biomas brasileiros
    const bmRow = el('div', undefined, 'bio-biomas-strip');
    (ind.porBioma || []).slice(0, 6).forEach(bm => {
      const chip = el('button', undefined, 'bio-bm-chip' + (filterBioma === bm.id ? ' is-on' : ''));
      chip.type = 'button';
      chip.style.setProperty('--bm-cor', bm.cor);
      chip.append(
        el('strong', `${bm.emoji} ${bm.nome}`),
        el('small', `${bm.fauna} fauna · ${bm.flora} flora${bm.ameacadas ? ` · ${bm.ameacadas} ameaç.` : ''}`)
      );
      chip.onclick = () => { filterBioma = filterBioma === bm.id ? '' : bm.id; reload(); };
      bmRow.append(chip);
    });

    const nota = el('p', 'ℹ️ ' + (ind.coberturaNota || ''), 'bio-nota');
    indSec.append(indHead, fRow, kpiGrid, bmRow, nota);
    body.append(indSec);

    // 2. SUB-ABAS DO MÓDULO BIOMAS
    const nav = el('nav', undefined, 'bio-tabs');
    nav.setAttribute('aria-label', 'Seções do módulo BIOMAS');
    [
      ['fauna', '🐾 Fauna'],
      ['flora', '🌿 Flora'],
      ['diagnostico', '🔎 Diagnóstico'],
      ['cruzamento', '⚡ Cruzamento & Fontes'],
      ['registrar', '➕ Registrar Espécie'],
    ].forEach(([id, lbl]) => {
      const b = el('button', lbl, 'bio-tab' + (subTab === id ? ' is-on' : ''));
      b.type = 'button';
      b.onclick = () => { subTab = id; paint(d); };
      nav.append(b);
    });
    body.append(nav);

    const content = el('div', undefined, 'bio-content');
    body.append(content);

    if (subTab === 'registrar') {
      paintForm(content, d, terras, povos, organizacoes, toast, reload);
      return;
    }

    if (subTab === 'cruzamento') {
      paintCruzamentoFontes(content, d);
      return;
    }

    // Busca rápida por espécie
    const sWrap = el('div', undefined, 'bio-search-row');
    const qInp = el('input', undefined, 'bio-search');
    qInp.type = 'search';
    qInp.placeholder = 'Buscar espécie por nome popular, científico ou habitat…';
    qInp.value = filterQ;
    let tmr = 0;
    qInp.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { filterQ = qInp.value.trim(); reload(); }, 280); };
    sWrap.append(qInp);
    content.append(sWrap);

    let list = d.especies || [];
    if (subTab === 'fauna') list = list.filter(x => x.reino === 'fauna');
    else if (subTab === 'flora') list = list.filter(x => x.reino === 'flora');

    if (subTab === 'diagnostico') {
      const diagInfo = el('div', undefined, 'bio-diag-banner');
      diagInfo.append(
        el('strong', '🔎 Diagnóstico Ambiental — O que existe e o que está faltando'),
        el('p', 'Diferencia 5 estados: Presença confirmada · Presença provável · Ausência de registros recentes · Desaparecimento regional comprovado · Informação insuficiente. A ausência de registros nunca é tratada automaticamente como extinção.')
      );
      content.append(diagInfo);
    }

    if (!list.length) {
      content.append(el('p', 'Nenhuma espécie encontrada neste filtro. Use "➕ Registrar Espécie" para contribuir com o inventário.', 'bio-empty'));
      return;
    }

    const grid = el('div', undefined, 'bio-grid');
    list.forEach(esp => grid.append(buildSpeciesCard(esp, d, toast, reload)));
    content.append(grid);
  };

  const reload = () => fetchBiomas().then(paint).catch(err => {
    body.replaceChildren(el('p', err.message, 'bio-empty'));
  });

  reload();
}

function buildSpeciesCard(esp, d, toast, reload) {
  const card = el('article', undefined, 'bio-card');
  const top = el('div', undefined, 'bio-card-top');
  const titleWrap = el('div', undefined, 'bio-card-titles');
  titleWrap.append(
    el('strong', `${esp.reino === 'fauna' ? '🐾' : '🌿'} ${esp.nomePopular}`),
    esp.nomeCientifico ? el('em', esp.nomeCientifico) : el('small', esp.categoria || '')
  );
  const pills = el('div', undefined, 'bio-pills');
  const bPill = el('span', `${esp.biomaEmoji} ${esp.biomaNome}`, 'bio-pill');
  bPill.style.borderColor = esp.biomaCor;
  const cPill = el('span', esp.conservacaoLabel, 'bio-pill is-solid');
  cPill.style.background = esp.conservacaoCor;
  const dPill = el('span', esp.diagnosticoLabel, 'bio-pill');
  dPill.style.color = esp.diagnosticoCor;
  dPill.style.borderColor = esp.diagnosticoCor;
  pills.append(bPill, cPill, dPill);
  if (esp.status === 'pendente') pills.append(el('span', '⏳ Em curadoria', 'bio-pill'));
  top.append(titleWrap, pills);
  card.append(top);

  const meta = el('div', undefined, 'bio-card-meta');
  if (esp.habitat) meta.append(el('p', `Habitat: ${esp.habitat}`));
  if (esp.reino === 'fauna' && esp.alimentacao) meta.append(el('p', `Alimentação: ${esp.alimentacao}`));
  if (esp.reino === 'flora' && esp.frutasSementes) meta.append(el('p', `Frutas / Sementes: ${esp.frutasSementes}`));
  if (esp.utilidadeEcologica) meta.append(el('p', `Papel ecológico: ${esp.utilidadeEcologica}`));
  meta.append(el('small', `Fonte: ${esp.fonte || 'Registro comunitário'} · Último registro: ${fmtDate(esp.dataUltimoRegistro)}${esp.uf ? ` · ${esp.uf}` : ''}`));
  card.append(meta);

  if (esp.coordenadaProtegida) {
    card.append(el('div', '🔒 Localização exata protegida (~10 km) para evitar caça ou exploração desta espécie sensível.', 'bio-shield'));
  }
  if (esp.conhecimentoTradicionalProtegido) {
    card.append(el('div', '🛡️ Conhecimento tradicional protegido — uso restrito à comunidade, nunca utilizado para treino de IA.', 'bio-shield is-trad'));
  }

  if (Array.isArray(esp.imagens) && esp.imagens.length) {
    const gal = el('div', undefined, 'bio-card-media');
    esp.imagens.forEach(src => {
      const a = el('a', undefined, 'bio-card-thumb');
      a.href = src; a.target = '_blank'; a.rel = 'noopener';
      const im = el('img'); im.src = src; im.alt = esp.nomePopular; im.loading = 'lazy';
      a.append(im);
      gal.append(a);
    });
    card.append(gal);
  }
  if (esp.audio?.data) {
    const aud = el('audio', undefined, 'bio-card-audio');
    aud.controls = true;
    aud.src = esp.audio.data;
    card.append(aud);
  }
  if (esp.video) {
    const vid = el('video', undefined, 'gf-vid-player');
    vid.controls = true;
    vid.playsInline = true;
    vid.preload = 'none';
    vid.src = esp.video;
    card.append(vid);
  }
  if (Array.isArray(esp.arquivos) && esp.arquivos.length) {
    const fl = el('div', undefined, 'bio-card-files');
    esp.arquivos.forEach(f => {
      const a = el('a', `📄 ${f.name || 'Arquivo'}`, 'bio-file-chip');
      a.href = f.data; a.download = f.name || 'arquivo';
      fl.append(a);
    });
    card.append(fl);
  }

  if (Array.isArray(esp.linksOficiais) && esp.linksOficiais.length) {
    const ext = el('div', undefined, 'bio-ext-links');
    esp.linksOficiais.forEach(lk => {
      const a = el('a', `🔗 ${lk.label}`, 'bio-ext-chip');
      a.href = lk.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      ext.append(a);
    });
    card.append(ext);
  }

  const foot = el('div', undefined, 'bio-card-foot');
  const obsBtn = el('button', '+ Registrar avistamento', 'bio-mini-btn');
  obsBtn.type = 'button';
  const obsForm = el('form', undefined, 'bio-obs-form');
  obsForm.hidden = true;
  const obsInp = el('input'); obsInp.placeholder = 'Descreva o avistamento ou mudança observada…'; obsInp.maxLength = 400; obsInp.required = true;
  const obsSend = el('button', 'Enviar', 'opy-primary'); obsSend.type = 'submit';
  obsForm.append(obsInp, obsSend);
  obsBtn.onclick = () => { obsForm.hidden = !obsForm.hidden; if (!obsForm.hidden) obsInp.focus(); };
  obsForm.onsubmit = async e => {
    e.preventDefault();
    obsSend.disabled = true;
    try {
      await postBiomas({ action: 'biomas_observacao_add', especieId: esp.id, nota: obsInp.value.trim(), diagnostico: 'presenca_confirmada' });
      toast('Avistamento registrado no histórico do BIOMAS!');
      reload();
    } catch (err) { toast(err.message, true); obsSend.disabled = false; }
  };
  foot.append(obsBtn);

  if (esp.canModerate && esp.status === 'pendente') {
    const appB = el('button', '✓ Aprovar', 'opy-primary bio-mini-btn');
    appB.type = 'button';
    appB.onclick = async () => {
      try { await postBiomas({ action: 'biomas_especie_status', id: esp.id, status: 'aprovado' }); toast('Registro aprovado!'); reload(); }
      catch (err) { toast(err.message, true); }
    };
    foot.append(appB);
  }
  if (esp.canDelete) {
    const delB = el('button', 'Remover', 'preview-secondary bio-mini-btn');
    delB.type = 'button';
    delB.onclick = async () => {
      if (!confirm(`Remover "${esp.nomePopular}" do inventário BIOMAS?`)) return;
      try { await postBiomas({ action: 'biomas_especie_delete', id: esp.id }); toast('Registro removido.'); reload(); }
      catch (err) { toast(err.message, true); }
    };
    foot.append(delB);
  }
  card.append(foot, obsForm);
  return card;
}

function paintForm(host, d, terras, povos, organizacoes, toast, reload) {
  let picked = null;
  const form = el('form', undefined, 'bio-form');
  form.append(el('h4', '➕ Catalogar Espécie no Inventário BIOMAS'));

  const g1 = el('div', undefined, 'bio-form-grid');
  const lReino = el('label', 'Módulo *');
  const sReino = el('select');
  sReino.append(new Option('🐾 Fauna (Animal)', 'fauna'), new Option('🌿 Flora (Planta / Árvore)', 'flora'));
  lReino.append(sReino);

  const lNome = el('label', 'Nome popular *');
  const iNome = el('input'); iNome.required = true; iNome.maxLength = 120; iNome.placeholder = 'Ex.: Arara-vermelha, Jatobá…';
  lNome.append(iNome);

  const lCient = el('label', 'Nome científico (opcional)');
  const iCient = el('input'); iCient.maxLength = 140; iCient.placeholder = 'Ex.: Ara chloropterus';
  lCient.append(iCient);

  const lBioma = el('label', 'Bioma *');
  const sBioma = el('select');
  (d.biomas || []).forEach(b => sBioma.append(new Option(`${b.emoji} ${b.nome}`, b.id)));
  lBioma.append(sBioma);

  const lCons = el('label', 'Estado de conservação *');
  const sCons = el('select');
  (d.conservacaoOpcoes || []).forEach(c => sCons.append(new Option(c.label, c.id)));
  lCons.append(sCons);

  const lDiag = el('label', 'Diagnóstico no território *');
  const sDiag = el('select');
  (d.diagnosticoOpcoes || []).forEach(c => sDiag.append(new Option(c.label, c.id)));
  lDiag.append(sDiag);

  const lUf = el('label', 'UF (Estado)');
  const iUf = el('input'); iUf.maxLength = 2; iUf.placeholder = 'Ex.: PA, AM, MT';
  lUf.append(iUf);

  const lTerra = el('label', 'Terra Indígena (opcional)');
  const sTerra = el('select'); sTerra.append(new Option('— Nenhuma —', ''));
  terras.forEach(t => sTerra.append(new Option(t.nome, t.id)));
  lTerra.append(sTerra);

  const lOrg = el('label', 'Comunidade / Quilombo / Organização (opcional)');
  const sOrg = el('select'); sOrg.append(new Option('— Nenhuma —', ''));
  (organizacoes || []).forEach(o => sOrg.append(new Option(`${o.nome}${o.uf ? ` (${o.uf})` : ''}`, o.id)));
  lOrg.append(sOrg);

  g1.append(lReino, lNome, lCient, lBioma, lCons, lDiag, lUf, lTerra, lOrg);

  const lHab = el('label', 'Habitat / características ambientais');
  const iHab = el('textarea'); iHab.rows = 2; iHab.maxLength = 280; iHab.placeholder = 'Descreva o ambiente, alimentação, frutos ou importância ecológica…';
  lHab.append(iHab);

  const lFonte = el('label', 'Fonte da informação (opcional)');
  const iFonte = el('input'); iFonte.maxLength = 180; iFonte.placeholder = 'Ex.: Registro comunitário, ICMBio, IBGE…';
  lFonte.append(iFonte);

  const tradLbl = el('label', undefined, 'gf-share-chk');
  const tradChk = el('input'); tradChk.type = 'checkbox';
  tradLbl.append(tradChk, el('span', '🛡️ Conhecimento tradicional protegido (protege coordenadas e nunca é enviado para IA)'));

  // Evidências: Câmera Traseira, Câmera Frontal, Áudio e Arquivo/Galeria (celular ou PC)
  let imagens = [];
  let audioPayload = null;
  let audioPreviewUrl = '';
  let arquivos = [];
  let mediaRec = null, recStream = null, recChunks = [], recTimer = 0, recSec = 0, recActive = false;

  const mediaBox = el('div', undefined, 'bio-media-box');
  mediaBox.append(el('div', '📷 Fotos, Áudio e Arquivos (celular ou computador)', 'bio-media-title'));
  const mediaGrid = el('div', undefined, 'bio-media-grid');

  const mkMediaBtn = (ico, title, subTxt, cls = '') => {
    const b = el('button', undefined, `bio-media-btn ${cls}`.trim());
    b.type = 'button';
    const subEl = el('small', subTxt);
    b.append(el('span', ico, 'bio-media-ico'), el('strong', title), subEl);
    return { b, subEl };
  };

  const rear = mkMediaBtn('📷', 'Câmera traseira', 'Tirar foto');
  const front = mkMediaBtn('🤳', 'Câmera frontal', 'Selfie / rosto');
  const mic = mkMediaBtn('🎙️', 'Gravar áudio', 'Toque p/ falar', 'is-audio');
  const fileBtn = mkMediaBtn('📁', 'Arquivo / Galeria', 'Foto, áudio ou PDF');

  const fileInp = document.createElement('input');
  fileInp.type = 'file';
  fileInp.accept = 'image/*,audio/*,.pdf,.doc,.docx,.txt,.csv,.geojson,.kml';
  fileInp.multiple = true;
  fileInp.hidden = true;

  const thumbsEl = el('div', undefined, 'bio-thumbs');
  const audioPrevEl = el('div', undefined, 'bio-audio-prev'); audioPrevEl.hidden = true;
  const filesPrevEl = el('div', undefined, 'bio-files-list');

  const paintMedia = () => {
    thumbsEl.replaceChildren();
    imagens.forEach((imObj, idx) => {
      const box = el('div', undefined, 'gf-thumb-edit');
      const im = el('img'); im.src = imObj.data; im.alt = imObj.name || 'Foto';
      const rm = el('button', '✕', 'gf-thumb-rm'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remover foto');
      rm.onclick = () => { imagens.splice(idx, 1); paintMedia(); };
      box.append(im, rm);
      thumbsEl.append(box);
    });
    rear.subEl.textContent = imagens.length ? `${imagens.length}/5 foto(s)` : 'Tirar foto';

    audioPrevEl.replaceChildren();
    if (audioPayload && audioPreviewUrl) {
      audioPrevEl.hidden = false;
      const pl = el('audio', undefined, 'bio-card-audio'); pl.controls = true; pl.src = audioPreviewUrl;
      const rmA = el('button', '✕', 'gf-thumb-rm'); rmA.type = 'button'; rmA.setAttribute('aria-label', 'Remover áudio');
      rmA.onclick = () => {
        try { URL.revokeObjectURL(audioPreviewUrl); } catch {}
        audioPayload = null; audioPreviewUrl = '';
        if (!recActive) mic.subEl.textContent = 'Toque p/ falar';
        paintMedia();
      };
      audioPrevEl.append(pl, rmA);
      if (!recActive) mic.subEl.textContent = '✓ Áudio pronto';
    } else {
      audioPrevEl.hidden = true;
    }

    filesPrevEl.replaceChildren();
    arquivos.forEach((f, idx) => {
      const chip = el('span', undefined, 'bio-file-chip');
      chip.append(el('span', `📄 ${f.name}`));
      const rmF = el('button', '✕', 'bio-file-rm'); rmF.type = 'button'; rmF.setAttribute('aria-label', 'Remover arquivo');
      rmF.onclick = () => { arquivos.splice(idx, 1); paintMedia(); };
      chip.append(rmF);
      filesPrevEl.append(chip);
    });
    fileBtn.subEl.textContent = arquivos.length ? `${arquivos.length} arquivo(s)` : 'Foto, áudio ou PDF';
  };

  const openCam = mode => {
    const camFn = window.OpyGuardiaoMedia?.openCamera;
    if (camFn) {
      camFn(imObj => {
        imagens = [...imagens, imObj].slice(0, 5);
        paintMedia();
        toast('Foto capturada!');
      }, mode);
      return;
    }
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', mode);
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { imagens = [...imagens, { name: f.name, data: String(r.result || '') }].slice(0, 5); paintMedia(); };
      r.readAsDataURL(f);
    };
    inp.click();
  };
  rear.b.onclick = () => openCam('environment');
  front.b.onclick = () => openCam('user');

  const stopRec = () => {
    clearInterval(recTimer); recTimer = 0; recActive = false;
    mic.b.classList.remove('is-recording');
    if (mediaRec && mediaRec.state !== 'inactive') { try { mediaRec.stop(); } catch {} }
    if (recStream) { recStream.getTracks().forEach(t => t.stop()); recStream = null; }
  };
  mic.b.onclick = async () => {
    if (recActive) { stopRec(); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('Seu navegador não suporta gravação direta. Use "Arquivo / Galeria" para enviar um áudio.', true);
      return;
    }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported?.(m)) || '';
      mediaRec = mime ? new MediaRecorder(recStream, { mimeType: mime }) : new MediaRecorder(recStream);
      recChunks = []; recSec = 0; recActive = true;
      mic.b.classList.add('is-recording');
      mic.subEl.textContent = 'Gravando 0:00 · Parar';
      recTimer = setInterval(() => {
        recSec++;
        mic.subEl.textContent = `Gravando ${Math.floor(recSec / 60)}:${String(recSec % 60).padStart(2, '0')} · Parar`;
        if (recSec >= 60) stopRec();
      }, 1000);
      mediaRec.ondataavailable = ev => { if (ev.data?.size > 0) recChunks.push(ev.data); };
      mediaRec.onstop = () => {
        const finalType = (mediaRec?.mimeType || mime || 'audio/webm').split(';')[0];
        const blob = new Blob(recChunks, { type: finalType });
        if (blob.size < 200) { paintMedia(); return; }
        if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
        audioPreviewUrl = URL.createObjectURL(blob);
        const ext = finalType.includes('mp4') ? 'm4a' : finalType.includes('ogg') ? 'ogg' : 'webm';
        const rd = new FileReader();
        rd.onload = () => {
          audioPayload = { name: `biomas-audio.${ext}`, type: finalType, data: String(rd.result || '') };
          paintMedia();
          toast('Áudio gravado!');
        };
        rd.readAsDataURL(blob);
      };
      mediaRec.start();
    } catch {
      stopRec();
      toast('Permita o microfone ou envie um áudio por "Arquivo / Galeria".', true);
    }
  };

  fileBtn.b.onclick = () => fileInp.click();
  fileInp.onchange = async () => {
    const list = Array.from(fileInp.files || []);
    fileInp.value = '';
    for (const f of list) {
      if (f.size > 6 * 1024 * 1024) { toast(`${f.name}: máximo 6 MB.`, true); continue; }
      if (/^image\//i.test(f.type)) {
        if (window.OpyGuardiaoMedia?.readImageFiles) {
          const added = await window.OpyGuardiaoMedia.readImageFiles([f], 5 - imagens.length);
          imagens = [...imagens, ...added].slice(0, 5);
        } else {
          const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result || '')); r.readAsDataURL(f); });
          imagens = [...imagens, { name: f.name, data }].slice(0, 5);
        }
      } else if (/^audio\//i.test(f.type)) {
        const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result || '')); r.readAsDataURL(f); });
        if (audioPreviewUrl) { try { URL.revokeObjectURL(audioPreviewUrl); } catch {} }
        audioPreviewUrl = data;
        audioPayload = { name: f.name, type: f.type, data };
      } else {
        if (f.size > 1.7 * 1024 * 1024) { toast(`${f.name}: documentos até 1,7 MB.`, true); continue; }
        const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result || '')); r.readAsDataURL(f); });
        arquivos = [...arquivos, { name: f.name, type: f.type || 'application/octet-stream', size: f.size, data }].slice(0, 4);
      }
    }
    paintMedia();
  };

  const bioVideo = window.OpyGuardiaoMedia?.createVideoWidget ? window.OpyGuardiaoMedia.createVideoWidget() : null;
  mediaGrid.append(rear.b, front.b, mic.b, fileBtn.b);
  mediaBox.append(mediaGrid, fileInp, thumbsEl, audioPrevEl, filesPrevEl, ...(bioVideo ? [bioVideo.el] : []));

  // Entrega 3 — Triagem auxiliar por IA (sempre exige validação humana e respeita conhecimento tradicional)
  const iaBox = el('div', undefined, 'bio-ia-box');
  const iaHead = el('div', undefined, 'bio-ia-head');
  iaHead.append(
    el('strong', '🤖 Identificação Auxiliar (IA · Validação Humana Obrigatória)'),
    el('small', 'Analisa o bioma, foto anexada e pistas visuais para sugerir espécies candidatas — nunca salva sem sua confirmação.')
  );
  const iaRow = el('div', undefined, 'bio-ia-row');
  const iaPistas = el('input', undefined, 'bio-ia-inp');
  iaPistas.type = 'text'; iaPistas.maxLength = 160;
  iaPistas.placeholder = 'Pistas opcionais: ex. "ave azul grande", "árvore com ouriço"…';
  const iaBtn = el('button', '🤖 Sugerir espécie', 'bio-ia-btn');
  iaBtn.type = 'button';
  const iaOut = el('div', undefined, 'bio-ia-out');
  const syncIaState = () => {
    iaBtn.disabled = tradChk.checked;
    if (tradChk.checked) {
      iaOut.replaceChildren(el('p', '🛡️ IA bloqueada automaticamente: conhecimento tradicional protegido nunca sai do seu controle.', 'bio-ia-warn'));
    } else if (iaOut.querySelector('.bio-ia-warn')) {
      iaOut.replaceChildren();
    }
  };
  tradChk.onchange = syncIaState;
  iaBtn.onclick = async () => {
    if (tradChk.checked) { syncIaState(); return; }
    iaBtn.disabled = true;
    iaOut.replaceChildren(el('p', 'Analisando bioma, foto e pistas visuais…', 'bio-nota'));
    try {
      const res = await postBiomas({
        action: 'biomas_ia_sugerir',
        reino: sReino.value,
        bioma: sBioma.value,
        pistas: [iaPistas.value.trim(), iNome.value.trim(), iHab.value.trim()].filter(Boolean).join(' '),
        imagens: imagens.map(x => x.data),
        conhecimentoTradicionalProtegido: tradChk.checked,
        ...(picked ? { latitude: picked.lat, longitude: picked.lng } : {}),
      });
      iaOut.replaceChildren();
      if (res.aviso) iaOut.append(el('p', '⚠️ ' + res.aviso, 'bio-nota'));
      const list = res.sugestoes || [];
      if (!list.length) {
        iaOut.append(el('p', 'Nenhuma correspondência clara encontrada. Preencha manualmente os campos acima.', 'bio-empty'));
      } else {
        list.forEach(sg => {
          const item = el('div', undefined, 'bio-ia-item');
          const info = el('div', undefined, 'bio-ia-info');
          info.append(
            el('strong', `${sg.reino === 'fauna' ? '🐾' : '🌿'} ${sg.nomePopular} (${sg.confianca}%)`),
            sg.nomeCientifico ? el('em', sg.nomeCientifico) : el('span', ''),
            el('small', sg.justificativa || '')
          );
          const useB = el('button', 'Usar sugestão', 'bio-mini-btn');
          useB.type = 'button';
          useB.onclick = () => {
            sReino.value = sg.reino;
            iNome.value = sg.nomePopular;
            if (sg.nomeCientifico) iCient.value = sg.nomeCientifico;
            if (sg.bioma) sBioma.value = sg.bioma;
            if (sg.conservacao) sCons.value = sg.conservacao;
            if (sg.habitat && !iHab.value.trim()) iHab.value = sg.habitat;
            iFonte.value = 'Triagem auxiliar IA · validado por revisão humana';
            toast(`Sugestão "${sg.nomePopular}" preenchida — revise antes de enviar!`);
          };
          item.append(info, useB);
          iaOut.append(item);
        });
      }
    } catch (err) {
      iaOut.replaceChildren(el('p', err.message, 'bio-ia-warn'));
    } finally {
      iaBtn.disabled = tradChk.checked;
    }
  };
  iaRow.append(iaPistas, iaBtn);
  iaBox.append(iaHead, iaRow, iaOut);

  const mapBox = el('div', undefined, 'gf-picker-stage gf-den-picker');
  const coordNote = el('small', 'Toque no mapa Planeta Brasil para marcar a região (espécies ameaçadas têm coordenada protegida automaticamente).', 'bio-nota');
  if (window.OpyGeoMap) {
    const m = window.OpyGeoMap.create(mapBox, {
      mode: 'pick',
      theme: 'planeta',
      pickTipo: 'fauna_flora',
      onPick: ll => {
        picked = ll;
        coordNote.textContent = `✓ Região marcada (${ll.lat.toFixed(4)}°, ${ll.lng.toFixed(4)}°)`;
      }
    });
    m.setData({ terras });
  }

  const sub = el('button', undefined, 'bio-submit');
  sub.type = 'submit';
  sub.append(
    el('strong', '📤 ENVIAR REGISTRO'),
    el('small', 'Salva a espécie no inventário do BIOMAS')
  );

  form.append(g1, lHab, lFonte, tradLbl, mediaBox, iaBox, mapBox, coordNote, sub);
  form.onsubmit = async e => {
    e.preventDefault();
    if (bioVideo?.isUploading()) { toast('Aguarde o vídeo terminar de carregar e otimizar antes de enviar.', true); return; }
    if (recActive) stopRec();
    sub.disabled = true;
    try {
      await postBiomas({
        action: 'biomas_especie_create',
        reino: sReino.value,
        nomePopular: iNome.value.trim(),
        nomeCientifico: iCient.value.trim(),
        bioma: sBioma.value,
        conservacao: sCons.value,
        diagnostico: sDiag.value,
        uf: iUf.value.trim().toUpperCase(),
        terraId: sTerra.value,
        ...(sOrg.value ? { organizacaoId: sOrg.value } : {}),
        habitat: iHab.value.trim(),
        fonte: iFonte.value.trim(),
        conhecimentoTradicionalProtegido: tradChk.checked,
        imagens: imagens.map(x => x.data),
        ...(audioPayload ? { audio: audioPayload } : {}),
        ...(arquivos.length ? { arquivos } : {}),
        ...(bioVideo?.getId() ? { uploadedVideoId: bioVideo.getId() } : {}),
        ...(picked ? { latitude: picked.lat, longitude: picked.lng } : {}),
      });
      toast('Espécie catalogada no módulo BIOMAS!');
      subTab = sReino.value;
      reload();
    } catch (err) {
      toast(err.message, true);
      sub.disabled = false;
    }
  };
  host.append(form);
}

function paintCruzamentoFontes(host, d) {
  const cruz = d.cruzamento || { resumo: {}, alertas: [] };
  const res = cruz.resumo || {};

  const sec1 = el('section', undefined, 'bio-cruz-sec');
  sec1.append(
    el('h4', '⚡ Cruzamento de Denúncias × Biodiversidade'),
    el('p', 'Identifica automaticamente quais espécies catalogadas (especialmente ameaçadas, vulneráveis ou raras) estão na área de influência de denúncias ambientais do Guardião.', 'bio-nota')
  );

  const kpis = el('div', undefined, 'bio-cruz-kpis');
  [
    ['🚨', res.riscoAlto || 0, 'Alertas de Risco Alto'],
    ['🧬', res.especiesEmRisco || 0, 'Espécies sensíveis em risco'],
    ['📍', res.totalAlertas || 0, 'Denúncias cruzadas'],
  ].forEach(([em, v, l]) => {
    const k = el('div', undefined, 'bio-cruz-kpi');
    k.append(el('span', em), el('strong', String(v)), el('small', l));
    kpis.append(k);
  });
  sec1.append(kpis);

  if (!(cruz.alertas || []).length) {
    sec1.append(el('p', 'Nenhuma denúncia ativa cruzada neste filtro no momento.', 'bio-empty'));
  } else {
    const list = el('div', undefined, 'bio-cruz-list');
    cruz.alertas.forEach(al => {
      const card = el('article', undefined, `bio-cruz-card is-${al.risco}`);
      const head = el('div', undefined, 'bio-cruz-head');
      head.append(
        el('strong', `${al.biomaEmoji} ${al.titulo}`),
        el('span', al.riscoLabel, `bio-pill is-solid bio-risco-${al.risco}`)
      );
      card.append(head, el('small', `Bioma: ${al.biomaNome} · ${al.totalAfetadas} espécie(s) na área (${al.ameacadasAfetadas} sensível/ameaçada)`));
      const ul = el('div', undefined, 'bio-cruz-sp');
      (al.especies || []).forEach(sp => {
        const chip = el('span', `${sp.reino === 'fauna' ? '🐾' : '🌿'} ${sp.nomePopular} · ${sp.conservacaoLabel} · ${sp.motivo}`, 'bio-cruz-chip' + (sp.sensivel ? ' is-sens' : ''));
        ul.append(chip);
      });
      card.append(ul);
      list.append(card);
    });
    sec1.append(list);
  }

  const sec2 = el('section', undefined, 'bio-fontes-sec');
  sec2.append(
    el('h4', '📚 Fontes Científicas e Oficiais Integradas'),
    el('p', 'Bases públicas oficiais usadas como referência taxonômica, territorial e ambiental no módulo BIOMAS.', 'bio-nota')
  );
  const fGrid = el('div', undefined, 'bio-fontes-grid');
  (d.fontesOficiais || []).forEach(f => {
    const card = el('a', undefined, 'bio-fonte-card');
    card.href = f.url; card.target = '_blank'; card.rel = 'noopener noreferrer';
    card.append(
      el('strong', `🔗 ${f.nome}`),
      el('p', f.escopo),
      el('small', f.licenca)
    );
    fGrid.append(card);
  });
  sec2.append(fGrid);

  host.append(sec1, sec2);
}

window.OpyBiomas = { render };
})();
