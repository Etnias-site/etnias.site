(() => {
'use strict';
// Etnias Pagamentos 2.0 — Painel Administrativo Completo (16 seções §12) dentro da Maloca dos Caciques.
let subTab = 'visao';
let txFilterMod = '';
let txFilterStatus = '';
let txSearch = '';
let flowFilterDest = '';

const SUB_TABS = [
  ['visao', '1. Visão geral'],
  ['destino', '2. Destino & Carteiras'],
  ['transacoes', '3. Transações'],
  ['pendentes', '4. Pendentes'],
  ['conferencia', '5. Conferência Pix'],
  ['comprovantes', '6. Comprovantes'],
  ['mercado', '7. Mercado'],
  ['coleta', '8. Coleta'],
  ['servicos', '9. Serviços'],
  ['eventos', '10. Eventos'],
  ['comissoes', '11. Comissões'],
  ['repasses', '12. Repasses'],
  ['conciliacao', '13. Conciliação'],
  ['livro', '14. Livro financeiro'],
  ['relatorios', '15. Relatórios'],
  ['auditoria', '16. Auditoria'],
  ['configuracoes', '17. Configurações']
];

const fmtBRL = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(c) || 0) / 100);

function statusTone(st) {
  if (st === 'confirmed' || st === 'paid' || st === 'approved') return 'is-ok';
  if (st === 'rejected' || st === 'cancelled' || st === 'expired') return 'is-danger';
  if (st === 'proof_submitted' || st === 'under_review' || st === 'requested' || st === 'refunded') return 'is-warn';
  return 'is-muted';
}

function promptModal({ el, btn, title, help, fields, confirmLabel = 'Confirmar', danger = false }) {
  return new Promise(resolve => {
    const d = el('dialog', undefined, 'adm-dialog org-modal');
    const f = el('form', undefined, 'org-form');
    f.method = 'dialog';
    f.append(el('h3', title));
    if (help) f.append(el('p', help, 'adm-muted'));
    const refs = {};
    for (const spec of fields) {
      const wrap = el('label', spec.label, 'org-field');
      let inp;
      if (spec.type === 'textarea') { inp = el('textarea'); inp.rows = spec.rows || 3; }
      else if (spec.type === 'select') {
        inp = el('select');
        for (const [val, lbl] of spec.options || []) { const o = el('option', lbl); o.value = val; inp.append(o); }
      } else { inp = el('input'); inp.type = spec.type || 'text'; }
      if (spec.value !== undefined) inp.value = String(spec.value);
      if (spec.placeholder) inp.placeholder = spec.placeholder;
      if (spec.required) inp.required = true;
      wrap.append(inp);
      f.append(wrap);
      refs[spec.name] = inp;
    }
    const foot = el('div', undefined, 'org-form-foot');
    const cancel = el('button', 'Cancelar', 'adm-btn'); cancel.type = 'button'; cancel.onclick = () => { d.returnValue = 'cancel'; d.close(); };
    const ok = el('button', confirmLabel, 'adm-btn ' + (danger ? 'is-danger' : 'is-primary')); ok.type = 'submit';
    f.onsubmit = e => { e.preventDefault(); d.returnValue = 'ok'; d.close(); };
    foot.append(cancel, ok);
    f.append(foot);
    d.append(f);
    document.body.append(d);
    d.addEventListener('close', () => {
      const out = d.returnValue === 'ok' ? Object.fromEntries(Object.entries(refs).map(([k, i]) => [k, i.value.trim()])) : null;
      d.remove();
      resolve(out);
    });
    d.showModal();
  });
}

window.OpyAdminPaymentsView = function ({ data, el, btn, pill, table, fmtDate, act, toast, render }) {
  const pay = data.paymentsAdmin;
  if (!pay) return el('p', 'Sem permissão para acessar o módulo Etnias Pagamentos.', 'adm-denied');

  const wrap = el('div', undefined, 'pay-adm-wrap');

  // Faixa superior com status de configuração e aviso jurídico/operacional (§18)
  const banner = el('div', undefined, 'adm-card pay-adm-banner');
  const bHead = el('div', undefined, 'pay-adm-banner-row');
  bHead.append(
    el('strong', 'Etnias Pagamentos 2.0 · Núcleo Financeiro Centralizado'),
    pill(pay.pixConfigured ? 'Pix central configurado' : 'Chave Pix pendente de configuração', pay.pixConfigured ? 'is-ok' : 'is-warn'),
    pill(pay.mercadoPagoConfigured ? 'Mercado Pago / ML configurado' : 'Mercado Pago / ML não configurado', pay.mercadoPagoConfigured ? 'is-ok' : 'is-muted'),
    pill(pay.trialBalance?.balanced ? 'Partidas dobradas: equilibrado' : 'Atenção: verificar balancete', pay.trialBalance?.balanced ? 'is-ok' : 'is-danger'),
    pill(`Modo: ${pay.providerMode} (confirmação manual)`, 'is-muted')
  );
  banner.append(bHead, el('p', pay.legalNotice, 'adm-muted pay-legal-note'));
  wrap.append(banner);

  // Sub-navegação das 16 seções (§12)
  const nav = el('nav', undefined, 'pay-subnav');
  nav.setAttribute('aria-label', 'Seções de Etnias Pagamentos');
  for (const [id, label] of SUB_TABS) {
    const b = btn(label, () => { subTab = id; render(); }, 'pay-subtab' + (subTab === id ? ' is-active' : ''));
    if (id === 'comprovantes' && pay.kpis.proofsPendingCount > 0) b.append(' ', el('span', String(pay.kpis.proofsPendingCount), 'adm-count'));
    if (id === 'repasses' && pay.kpis.payoutsPendingCount > 0) b.append(' ', el('span', String(pay.kpis.payoutsPendingCount), 'adm-count'));
    if (id === 'pendentes' && pay.kpis.totalPendingCount > 0) b.append(' ', el('span', String(pay.kpis.totalPendingCount), 'adm-count'));
    nav.append(b);
  }
  wrap.append(nav);

  // Helpers de ação administrativa com justificativa & referência bancária
  const confirmTx = async t => {
    const res = await promptModal({
      el, btn,
      title: `Confirmar crédito bancário · ${t.transactionCode}`,
      help: `Valor: ${t.amountFormatted} (${t.moduleLabel}). REGRA FUNDAMENTAL: confirme SOMENTE após identificar o crédito real no extrato da conta central da Etnias Tecnologia.`,
      fields: [
        { name: 'bankReference', label: 'Identificador / E2EID do crédito no extrato bancário *', placeholder: 'Ex.: E12345678202612051200... ou NSU/DOC', required: true },
        { name: 'justification', label: 'Observação da conferência bancária', type: 'textarea', value: 'Crédito conferido no extrato da conta central' }
      ],
      confirmLabel: 'Confirmar pagamento'
    });
    if (res) act({ action: 'admin_payment_confirm', paymentId: t.id, bankReference: res.bankReference, justification: res.justification }, `Pagamento ${t.transactionCode} confirmado e contabilizado.`);
  };

  const rejectTx = async t => {
    const res = await promptModal({
      el, btn,
      title: `Recusar validação · ${t.transactionCode}`,
      help: 'A justificativa será registrada na auditoria e enviada ao pagador pelo Maracá.',
      fields: [{ name: 'reason', label: 'Justificativa da recusa *', type: 'textarea', required: true, placeholder: 'Ex.: Crédito não localizado no extrato ou valor divergente.' }],
      confirmLabel: 'Recusar pagamento',
      danger: true
    });
    if (res) act({ action: 'admin_payment_reject', paymentId: t.id, reason: res.reason }, `Transação ${t.transactionCode} marcada como não validada.`);
  };

  const refundTx = async t => {
    const res = await promptModal({
      el, btn,
      title: `Registrar devolução / estorno · ${t.transactionCode}`,
      help: `Gera lançamento contábil de estorno em partidas dobradas (${t.amountFormatted}) sem apagar os lançamentos originais.`,
      fields: [
        { name: 'bankReference', label: 'Referência da devolução no banco', placeholder: 'Ex.: ID da devolução Pix' },
        { name: 'justification', label: 'Justificativa obrigatória da devolução *', type: 'textarea', required: true }
      ],
      confirmLabel: 'Registrar devolução',
      danger: true
    });
    if (res) act({ action: 'admin_payment_refund', paymentId: t.id, bankReference: res.bankReference, justification: res.justification }, `Devolução de ${t.transactionCode} contabilizada.`);
  };

  const txActionsCell = t => {
    const box = el('div', undefined, 'adm-actions');
    if (pay.perms.review && ['pending', 'proof_submitted'].includes(t.status)) {
      box.append(btn('Conferir', () => act({ action: 'admin_payment_review', paymentId: t.id }, 'Transação em conferência.'), ''));
    }
    if (pay.perms.confirm && ['pending', 'proof_submitted', 'under_review', 'rejected'].includes(t.status)) {
      box.append(btn('Confirmar crédito', () => confirmTx(t), 'is-primary'));
    }
    if (pay.perms.confirm && ['pending', 'proof_submitted', 'under_review'].includes(t.status)) {
      box.append(btn('Recusar', () => rejectTx(t), 'is-danger-ghost'));
    }
    if (pay.perms.refund && t.status === 'confirmed') {
      box.append(btn('Devolver', () => refundTx(t), 'is-danger-ghost'));
    }
    return box;
  };

  const renderTxTable = list => {
    if (!list.length) return el('p', 'Nenhuma transação encontrada neste recorte.', 'adm-empty');
    return table(
      ['Código', 'Módulo / Ref.', 'Pagador → Beneficiário', 'Bruto / Com. / Líq.', 'Status', 'Data', 'Ações'],
      list.map(t => [
        el('code', t.transactionCode),
        `${t.moduleLabel} · ${t.description.slice(0, 44)}`,
        `${t.userName} → ${t.beneficiaryName}`,
        `${t.grossFormatted} · ${t.commissionFormatted} · ${t.netFormatted}`,
        pill(t.statusLabel, statusTone(t.status)),
        fmtDate(t.createdAt),
        txActionsCell(t)
      ])
    );
  };

  const kpi = (label, value, note) => {
    const c = el('section', undefined, 'adm-kpi');
    c.append(el('h3', label), el('p', value, 'adm-kpi-value'));
    if (note) c.append(el('p', note, 'adm-muted'));
    return c;
  };

  const body = el('div', undefined, 'pay-adm-body');

  // 1. VISÃO GERAL
  if (subTab === 'visao') {
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Total confirmado', fmtBRL(pay.kpis.totalConfirmedCents), `${pay.kpis.totalConfirmedCount} transação(ões)`),
      kpi('Aguardando confirmação', fmtBRL(pay.kpis.totalPendingCents), `${pay.kpis.totalPendingCount} pendente(s) · ${pay.kpis.proofsPendingCount} comprovante(s)`),
      kpi('Saldo Banco Central (Livro)', fmtBRL(pay.kpis.centralBankBalanceCents), `Divergência conciliação: ${fmtBRL(pay.kpis.divergenceCents)}`),
      kpi('Obrigações a repassar', fmtBRL(pay.kpis.thirdPartyObligationsCents), `${pay.kpis.payoutsPendingCount} repasse(s) em andamento`),
      kpi('Receita própria + Comissões', fmtBRL(pay.kpis.platformRevenueCents), `Comissões confirmadas: ${fmtBRL(pay.kpis.commissionsTotalCents)}`),
      kpi('Repasses concluídos', fmtBRL(pay.kpis.payoutsPaidCents), 'Transferências manuais liquidadas')
    );
    body.append(grid);

    const mc = pay.moneyControl;
    if (mc) {
      const destCard = el('section', undefined, 'adm-card');
      const dHead = el('div', undefined, 'pay-card-head');
      dHead.append(
        el('h3', 'Para onde foi o dinheiro (Controle da Administração)'),
        btn('Abrir Destino & Carteiras →', () => { subTab = 'destino'; render(); }, 'is-primary')
      );
      destCard.append(
        dHead,
        el('p', `Banco Central: ${fmtBRL(mc.bankBalanceCents)} · Saldo em Carteiras de Usuários: ${fmtBRL(mc.walletsLedgerCents)} (${mc.walletsCount} conta(s)) · Terceiros + Carteiras: ${fmtBRL(mc.thirdPartyTotalCents)} · Receita livre do Etnias (Planos, Comissões e Doações): ${fmtBRL(mc.etniasOwnRevenueCents)}.`, 'adm-muted'),
        table(
          ['Conta', 'Destinação', 'Pertence a', 'Saldo atual'],
          mc.breakdown.map(b => [
            el('code', b.code),
            b.label,
            pill(b.ownerLabel, b.owner === 'etnias' ? 'is-ok' : b.owner === 'usuarios' ? 'is-warn' : 'is-muted'),
            b.formatted
          ])
        )
      );
      body.append(destCard);
    }

    const modCard = el('section', undefined, 'adm-card');
    modCard.append(el('h3', 'Separação financeira por módulo do ecossistema OPY'));
    modCard.append(table(
      ['Módulo', 'Transações', 'Confirmadas', 'Pendentes', 'Bruto confirmado', 'Comissão', 'Líquido destinado'],
      Object.values(pay.byModule).map(m => [
        m.label, m.totalCount, m.confirmedCount, m.pendingCount,
        fmtBRL(m.grossConfirmed), fmtBRL(m.commissionConfirmed), fmtBRL(m.netConfirmed)
      ])
    ));
    body.append(modCard);
  }

  // 2. DESTINO DO DINHEIRO & CARTEIRAS DOS USUÁRIOS
  else if (subTab === 'destino') {
    const mc = pay.moneyControl || { bankBalanceCents: 0, walletsTotalCents: 0, walletsLedgerCents: 0, walletsCount: 0, thirdPartyTotalCents: 0, etniasOwnRevenueCents: 0, donationsTotalCents: 0, breakdown: [], wallets: [], recentFlows: [] };

    const openPdfReport = ({ period, responsible, notes, includeWallets, includeFlows }) => {
      const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const w = window.open('', '_blank', 'width=960,height=740');
      if (!w) { toast('Permita pop-ups para gerar o PDF do relatório.'); return; }
      const breakdownHtml = mc.breakdown.map(b => `<tr><td><code>${esc(b.code)}</code></td><td>${esc(b.label)}</td><td>${esc(b.ownerLabel)}</td><td class="r">${esc(b.formatted)}</td></tr>`).join('');
      const walletsHtml = includeWallets ? `<h2>Carteiras dos Usuários (${mc.wallets.length})</h2><table><thead><tr><th>Usuário</th><th class="r">Saldo atual</th><th class="r">Recarregado</th><th class="r">Gasto</th></tr></thead><tbody>${mc.wallets.length ? mc.wallets.map(u => `<tr><td>${esc(u.username ? `${u.name} (@${u.username})` : u.name)}</td><td class="r">${esc(u.balanceFormatted)}</td><td class="r">${esc(fmtBRL(u.totalCreditedCents))}</td><td class="r">${esc(fmtBRL(u.totalDebitedCents))}</td></tr>`).join('') : '<tr><td colspan="4">Nenhuma carteira com saldo.</td></tr>'}</tbody></table>` : '';
      const flowsHtml = includeFlows ? `<h2>Rastreamento Origem → Destino (${mc.recentFlows.length})</h2><table><thead><tr><th>Data</th><th>Código</th><th>Pagador</th><th>Origem</th><th>Destino apontado</th><th class="r">Bruto</th></tr></thead><tbody>${mc.recentFlows.length ? mc.recentFlows.map(f => `<tr><td>${esc(fmtDate(f.createdAt))}</td><td><code>${esc(f.transactionCode)}</code></td><td>${esc(f.userName)}</td><td>${esc(f.sourceLabel)}</td><td>${esc(f.destinationLabel)} · ${esc(f.beneficiaryName)}</td><td class="r">${esc(f.grossFormatted)}</td></tr>`).join('') : '<tr><td colspan="6">Nenhuma movimentação confirmada.</td></tr>'}</tbody></table>` : '';
      w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório Financeiro Etnias — ${esc(period)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;color:#111;padding:24px;font-size:12px}h1{font-size:18px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 8px;border-bottom:1px solid #ddd;padding-bottom:4px}.meta{color:#555;margin-bottom:14px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}.kpi{border:1px solid #ddd;border-radius:8px;padding:10px}.kpi small{display:block;color:#555}.kpi strong{font-size:15px}table{width:100%;border-collapse:collapse;margin-top:6px}th,td{border-bottom:1px solid #e5e5e5;padding:6px 8px;text-align:left}th{background:#f7f7f7}.r{text-align:right}@media print{body{padding:0}}</style></head><body><h1>Etnias Pagamentos · Relatório de Destino do Dinheiro &amp; Carteiras</h1><div class="meta">Período: <strong>${esc(period)}</strong> · Responsável: <strong>${esc(responsible)}</strong> · Emitido em: ${esc(new Date().toLocaleString('pt-BR'))}${notes ? `<br>Observações: ${esc(notes)}` : ''}</div><div class="kpis"><div class="kpi"><small>Banco Central (1001)</small><strong>${esc(fmtBRL(mc.bankBalanceCents))}</strong></div><div class="kpi"><small>Carteiras Usuários (2006)</small><strong>${esc(fmtBRL(mc.walletsLedgerCents))}</strong></div><div class="kpi"><small>Terceiros + Carteiras</small><strong>${esc(fmtBRL(mc.thirdPartyTotalCents))}</strong></div><div class="kpi"><small>Receita Livre Etnias</small><strong>${esc(fmtBRL(mc.etniasOwnRevenueCents))}</strong></div></div><h2>Mapa Contábil (Partidas Dobradas)</h2><table><thead><tr><th>Conta</th><th>Destino</th><th>Pertence a</th><th class="r">Saldo</th></tr></thead><tbody>${breakdownHtml}</tbody></table>${walletsHtml}${flowsHtml}<script>window.onload=function(){window.print();};</script></body></html>`);
      w.document.close();
    };

    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Banco Central (1001)', fmtBRL(mc.bankBalanceCents), 'Total real em conta da Etnias'),
      kpi('Carteiras de Usuários (2006)', fmtBRL(mc.walletsLedgerCents), `${mc.walletsCount} usuário(s) com saldo (soma carteiras: ${fmtBRL(mc.walletsTotalCents)})`),
      kpi('Obrigações Terceiros + Carteiras', fmtBRL(mc.thirdPartyTotalCents), 'Dinheiro que NÃO é receita livre do Etnias'),
      kpi('Receita Livre do Etnias', fmtBRL(mc.etniasOwnRevenueCents), `Inclui Doações ao Etnias: ${fmtBRL(mc.donationsTotalCents)}`)
    );
    body.append(grid);

    const pdfCard = el('section', undefined, 'adm-card');
    pdfCard.append(el('h3', 'Emitir relatório administrativo em PDF'));
    const pdfForm = el('form', undefined, 'org-form');
    const pdfGrid = el('div', undefined, 'org-form-grid');
    const mkPdfInput = (lbl, val, ph = '') => {
      const l = el('label', lbl, 'org-field');
      const i = el('input'); i.type = 'text'; i.value = val; if (ph) i.placeholder = ph;
      l.append(i); return { l, i };
    };
    const fPeriod = mkPdfInput('Período de referência', new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
    const fResp = mkPdfInput('Responsável pela prestação de contas', 'Administração Etnias');
    const fNotes = mkPdfInput('Observações (opcional)', '', 'Ex.: Conferência mensal de carteiras e doações');
    pdfGrid.append(fPeriod.l, fResp.l, fNotes.l);
    const pdfChecks = el('div', undefined, 'adm-actions');
    const mkChk = (lbl, checked = true) => {
      const l = el('label', undefined, 'adm-check');
      const c = el('input'); c.type = 'checkbox'; c.checked = checked;
      l.append(c, ' ', lbl); return { l, c };
    };
    const cWallets = mkChk('Incluir lista de Carteiras dos Usuários', true);
    const cFlows = mkChk('Incluir tabela Origem → Destino', true);
    const pdfSubmit = el('button', 'Baixar relatório em PDF', 'adm-btn is-primary');
    pdfSubmit.type = 'submit';
    pdfChecks.append(cWallets.l, cFlows.l, pdfSubmit);
    pdfForm.onsubmit = e => {
      e.preventDefault();
      openPdfReport({
        period: fPeriod.i.value.trim() || 'Atual',
        responsible: fResp.i.value.trim() || 'Administração Etnias',
        notes: fNotes.i.value.trim(),
        includeWallets: cWallets.c.checked,
        includeFlows: cFlows.c.checked
      });
    };
    pdfForm.append(pdfGrid, pdfChecks);
    pdfCard.append(pdfForm);
    body.append(pdfCard);

    const mapCard = el('section', undefined, 'adm-card');
    mapCard.append(
      el('h3', 'Mapa contábil: para onde cada valor foi apontado'),
      el('p', 'Separa o que pertence aos usuários (Carteira), o que é de terceiros (Vendedores, Coletas, Eventos, Fretes) e o que é receita própria ou doação da administração do Etnias.', 'adm-muted'),
      table(
        ['Conta', 'Destino', 'Pertence a', 'Saldo', 'Explicação'],
        mc.breakdown.map(b => [
          el('code', b.code),
          b.label,
          pill(b.ownerLabel, b.owner === 'etnias' ? 'is-ok' : b.owner === 'usuarios' ? 'is-warn' : 'is-muted'),
          b.formatted,
          b.note
        ])
      )
    );
    body.append(mapCard);

    const openWalletModal = w => {
      const d = el('dialog', undefined, 'adm-dialog org-modal');
      const box = el('div', undefined, 'org-form');
      box.append(
        el('h3', `Extrato da Carteira · ${w.name}`),
        el('p', `${w.username ? '@' + w.username + ' · ' : ''}Saldo atual: ${w.balanceFormatted} · Total recarregado: ${fmtBRL(w.totalCreditedCents)} · Total gasto: ${fmtBRL(w.totalDebitedCents)}`, 'adm-muted')
      );
      if (!w.recentEntries.length) box.append(el('p', 'Nenhuma movimentação registrada nesta carteira.', 'adm-empty'));
      else box.append(table(
        ['Data', 'Tipo', 'Valor', 'Saldo após', 'Descrição'],
        w.recentEntries.map(e => [
          fmtDate(e.at),
          pill(e.type === 'credit' ? 'Entrada' : 'Saída', e.type === 'credit' ? 'is-ok' : 'is-warn'),
          e.amountFormatted,
          e.balanceAfterFormatted,
          e.description
        ])
      ));
      const foot = el('div', undefined, 'org-form-foot');
      const closeBtn = el('button', 'Fechar', 'adm-btn is-primary');
      closeBtn.type = 'button';
      closeBtn.onclick = () => d.close();
      foot.append(closeBtn);
      box.append(foot);
      d.append(box);
      document.body.append(d);
      d.addEventListener('close', () => d.remove());
      d.showModal();
    };

    const wCard = el('section', undefined, 'adm-card');
    wCard.append(el('h3', `Carteiras dos usuários (${mc.wallets.length})`));
    if (!mc.wallets.length) wCard.append(el('p', 'Nenhum usuário possui saldo ou movimentação na Carteira Etnias ainda.', 'adm-empty'));
    else wCard.append(table(
      ['Usuário', 'Saldo atual', 'Total recarregado', 'Total gasto', 'Última movimentação', 'Ações'],
      mc.wallets.map(w => [
        w.username ? `${w.name} (@${w.username})` : w.name,
        w.balanceFormatted,
        fmtBRL(w.totalCreditedCents),
        fmtBRL(w.totalDebitedCents),
        w.lastAt ? fmtDate(w.lastAt) : '—',
        btn('Ver extrato', () => openWalletModal(w))
      ])
    ));
    body.append(wCard);

    const fCard = el('section', undefined, 'adm-card');
    const fBar = el('div', undefined, 'pay-filter-bar');
    const dSel = el('select');
    [
      ['', 'Todos os destinos'],
      ['acc_carteira_usuarios', 'Carteira do usuário'],
      ['acc_doacoes_etnias', 'Doação ao Etnias'],
      ['acc_projetos_destinar', 'Coleta / Projeto'],
      ['acc_vendedores_pagar', 'Vendedor / Mercado'],
      ['acc_eventos_repassar', 'Eventos'],
      ['acc_receita_propria', 'Planos / Impulsos / Serviços']
    ].forEach(([v, l]) => { const o = el('option', l); o.value = v; dSel.append(o); });
    dSel.value = flowFilterDest;
    dSel.onchange = () => { flowFilterDest = dSel.value; render(); };
    fBar.append(dSel);
    const flows = mc.recentFlows.filter(f => !flowFilterDest || f.destinationAccount === flowFilterDest);
    fCard.append(el('h3', `Rastreamento Origem → Destino (${flows.length})`), fBar);
    if (!flows.length) fCard.append(el('p', 'Nenhuma movimentação confirmada neste recorte ainda.', 'adm-empty'));
    else fCard.append(table(
      ['Data', 'Código', 'Pagador', 'Origem', 'Destino apontado', 'Bruto / Com. / Líq.', 'Status'],
      flows.map(f => [
        fmtDate(f.createdAt),
        el('code', f.transactionCode),
        f.userName,
        pill(f.sourceLabel, f.sourceKind === 'wallet' ? 'is-warn' : 'is-ok'),
        `${f.destinationLabel} · ${f.beneficiaryName}`,
        `${f.grossFormatted} · ${f.commissionFormatted} · ${f.netFormatted}`,
        pill(f.statusLabel, statusTone(f.status))
      ])
    ));
    body.append(fCard);
  }

  // 2. TRANSAÇÕES
  else if (subTab === 'transacoes') {
    const bar = el('div', undefined, 'pay-filter-bar');
    const qInp = el('input'); qInp.type = 'search'; qInp.placeholder = 'Buscar por código, pagador ou descrição…'; qInp.value = txSearch;
    qInp.oninput = () => { txSearch = qInp.value; render(); };
    const mSel = el('select');
    [['', 'Todos os módulos'], ['mercado', 'Mercado'], ['coleta', 'Coleta'], ['servicos', 'Serviços'], ['eventos', 'Eventos']].forEach(([v, l]) => { const o = el('option', l); o.value = v; mSel.append(o); });
    mSel.value = txFilterMod; mSel.onchange = () => { txFilterMod = mSel.value; render(); };
    const sSel = el('select');
    [['', 'Todos os status'], ['pending', 'Aguardando'], ['proof_submitted', 'Comprovante enviado'], ['under_review', 'Em conferência'], ['confirmed', 'Confirmado'], ['rejected', 'Não validado'], ['expired', 'Vencido'], ['cancelled', 'Cancelado'], ['refunded', 'Devolvido']].forEach(([v, l]) => { const o = el('option', l); o.value = v; sSel.append(o); });
    sSel.value = txFilterStatus; sSel.onchange = () => { txFilterStatus = sSel.value; render(); };
    bar.append(qInp, mSel, sSel);
    const filtered = pay.payments.filter(t =>
      (!txFilterMod || t.module === txFilterMod) &&
      (!txFilterStatus || t.status === txFilterStatus) &&
      (!txSearch.trim() || `${t.transactionCode} ${t.userName} ${t.beneficiaryName} ${t.description} ${t.referenceId}`.toLowerCase().includes(txSearch.trim().toLowerCase()))
    );
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', `Todas as transações (${filtered.length})`), bar, renderTxTable(filtered));
    body.append(card);
  }

  // 3. PAGAMENTOS PENDENTES
  else if (subTab === 'pendentes') {
    const list = pay.payments.filter(t => ['pending', 'proof_submitted', 'under_review', 'expired'].includes(t.status));
    const card = el('section', undefined, 'adm-card');
    const head = el('div', undefined, 'pay-card-head');
    head.append(el('h3', `Pagamentos pendentes e vencidos (${list.length})`));
    if (pay.perms.review) head.append(btn('Varrer cobranças vencidas', () => act({ action: 'admin_payment_expire_sweep' }, 'Verificação de vencimentos concluída.')));
    card.append(head, renderTxTable(list));
    body.append(card);
  }

  // 4. CONFERÊNCIA PIX
  else if (subTab === 'conferencia') {
    const list = pay.payments.filter(t => ['pending', 'proof_submitted', 'under_review', 'rejected'].includes(t.status));
    const card = el('section', undefined, 'adm-card');
    card.append(
      el('h3', 'Conferência manual Pix (Extrato da Conta Central)'),
      el('p', 'Confira o crédito diretamente no extrato bancário da Etnias Tecnologia antes de confirmar. Envio de comprovante isolado não confirma pagamento.', 'adm-muted'),
      renderTxTable(list)
    );
    body.append(card);
  }

  // 5. COMPROVANTES
  else if (subTab === 'comprovantes') {
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', `Comprovantes privados (${pay.receipts.length})`), el('p', 'Armazenamento privado protegido por sessão administrativa e verificação SHA-256 contra reutilização.', 'adm-muted'));
    if (!pay.receipts.length) card.append(el('p', 'Nenhum comprovante enviado ainda.', 'adm-empty'));
    else {
      card.append(table(
        ['Transação', 'Pagador', 'Valor', 'Arquivo / Hash', 'Situação', 'Enviado em', 'Ações'],
        pay.receipts.map(r => {
          const link = el('a', r.fileName || 'Abrir comprovante', 'adm-link');
          link.href = r.downloadUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
          const fileCell = el('div'); fileCell.append(link, el('br'), el('small', r.fileHash.slice(0, 14) + '…', 'adm-muted'));
          if (r.duplicateHashElsewhere) fileCell.append(' ', pill('Hash repetido!', 'is-danger'));
          const acts = el('div', undefined, 'adm-actions');
          const tx = pay.payments.find(p => p.id === r.paymentId);
          if (tx && pay.perms.confirm && ['pending', 'proof_submitted', 'under_review'].includes(tx.status)) {
            acts.append(btn('Confirmar crédito', () => confirmTx(tx), 'is-primary'), btn('Recusar', () => rejectTx(tx), 'is-danger-ghost'));
          }
          return [el('code', r.transactionCode), r.userName, r.amountFormatted, fileCell, pill(r.reviewStatus, statusTone(r.reviewStatus)), fmtDate(r.submittedAt), acts];
        })
      ));
    }
    body.append(card);
  }

  // 6, 7, 8, 9. MÓDULOS INDIVIDUAIS (Mercado, Coleta, Serviços, Eventos)
  else if (['mercado', 'coleta', 'servicos', 'eventos'].includes(subTab)) {
    const modInfo = pay.byModule[subTab];
    const list = pay.payments.filter(t => t.module === subTab);
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi(`${modInfo.label} · Confirmado`, fmtBRL(modInfo.grossConfirmed), `${modInfo.confirmedCount} pago(s)`),
      kpi('Comissões retidas', fmtBRL(modInfo.commissionConfirmed), 'Regra registrada no momento da venda'),
      kpi('Valor líquido destinado', fmtBRL(modInfo.netConfirmed), subTab === 'servicos' ? 'Receita própria Etnias' : 'Destinado a beneficiários'),
      kpi('Pendentes no módulo', String(modInfo.pendingCount), `${modInfo.totalCount} total`)
    );
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', `Movimentações — ${modInfo.label}`), renderTxTable(list));
    body.append(grid, card);
  }

  // 10. COMISSÕES
  else if (subTab === 'comissoes') {
    const card = el('section', undefined, 'adm-card');
    card.append(el('h3', 'Regras comerciais e percentuais de comissão'), el('p', 'Alterações futuras nunca modificam retroativamente comissões de vendas já confirmadas (§9).', 'adm-muted'));
    if (pay.perms.commissions) {
      const f = el('form', undefined, 'org-form pay-inline-form');
      const grid = el('div', undefined, 'org-form-grid');
      const mSel = el('select');
      [['mercado', `Mercado (atual: ${pay.commissionRates.mercado}%)`], ['coleta', `Coleta (atual: ${pay.commissionRates.coleta}%)`], ['eventos', `Eventos (atual: ${pay.commissionRates.eventos}%)`]].forEach(([v, l]) => { const o = el('option', l); o.value = v; mSel.append(o); });
      const l1 = el('label', 'Módulo', 'org-field'); l1.append(mSel);
      const rInp = el('input'); rInp.type = 'number'; rInp.step = '0.01'; rInp.min = '0'; rInp.max = '50'; rInp.value = String(pay.commissionRates.mercado); rInp.required = true;
      mSel.onchange = () => { rInp.value = String(pay.commissionRates[mSel.value] ?? 0); };
      const l2 = el('label', 'Novo percentual (%)', 'org-field'); l2.append(rInp);
      const jInp = el('input'); jInp.required = true; jInp.placeholder = 'Justificativa contratual obrigatória';
      const l3 = el('label', 'Justificativa contratual *', 'org-field'); l3.append(jInp);
      grid.append(l1, l2, l3);
      const submit = el('button', 'Salvar nova comissão', 'adm-btn is-primary'); submit.type = 'submit';
      f.onsubmit = e => {
        e.preventDefault();
        act({ action: 'admin_payment_commission_save', module: mSel.value, ratePercent: Number(rInp.value), justification: jInp.value.trim() }, 'Regra de comissão atualizada e registrada no histórico.');
      };
      f.append(grid, submit);
      card.append(f);
    }
    const histCard = el('section', undefined, 'adm-card');
    histCard.append(el('h3', 'Histórico de alterações contratuais de comissão'));
    if (!pay.commissionHistory.length) histCard.append(el('p', 'Nenhuma alteração registrada ainda (padrão Mercado: 10%).', 'adm-empty'));
    else histCard.append(table(['Data', 'Módulo', 'Anterior', 'Novo', 'Justificativa', 'Responsável'], pay.commissionHistory.map(h => [fmtDate(h.created_at), h.module, `${(h.old_rate_bps / 100).toFixed(2)}%`, `${(h.new_rate_bps / 100).toFixed(2)}%`, h.justification, h.changedByName])));
    body.append(card, histCard);
  }

  // 11. REPASSES MANUAIS (4-OLHOS) + CICLO DIA 1º E DIA 15
  else if (subTab === 'repasses') {
    const benCard = el('section', undefined, 'adm-card');
    const repHead = el('div', undefined, 'pay-card-head');
    repHead.append(
      el('h3', 'Saldos disponíveis para repasse por beneficiário'),
      pay.payoutCycle ? pill(`${pay.payoutCycle.label} · Próximo: ${pay.payoutCycle.nextDateBr}`, 'is-info') : ''
    );
    if (pay.perms.payoutRequest && pay.beneficiaries.some(b => b.available > 0 && b.savedBankDetails)) {
      repHead.append(btn('📅 Gerar lote de repasses (Dia 1º / Dia 15)', async () => {
        const res = await promptModal({
          el, btn,
          title: 'Gerar lote de repasses do ciclo (Dia 1º / Dia 15)',
          help: 'Cria solicitações de repasse para todos os vendedores com saldo liberado e conta PIX/bancária cadastrada na Página de Vendas. Mantém a aprovação 4-olhos obrigatória.',
          fields: [{ name: 'justification', label: 'Observação do lote', value: `Lote de repasse · ${pay.payoutCycle?.nextDateBr || 'ciclo quinzenal'}` }],
          confirmLabel: 'Gerar lote agora'
        });
        if (res) act({ action: 'admin_payment_payout_batch', justification: res.justification }, 'Lote de repasses criado para aprovação 4-olhos.');
      }, 'is-primary'));
    }
    benCard.append(repHead, el('p', 'Separação 4-olhos obrigatória (§10): quem solicita um repasse não pode aprová-lo sozinho. Nunca repassa acima do saldo conciliado. Split padrão Mercado: 10% Etnias / 90% Vendedor (editável em Comissões).', 'adm-muted'));
    if (!pay.beneficiaries.length) benCard.append(el('p', 'Nenhum beneficiário com valores confirmados a repassar no momento.', 'adm-empty'));
    else {
      benCard.append(table(
        ['Beneficiário', 'Módulo', 'Confirmado líq.', 'Já repassado', 'Reservado', 'Disponível', 'Ação'],
        pay.beneficiaries.map(b => [
          b.beneficiaryName, b.moduleLabel, fmtBRL(b.confirmedNet), fmtBRL(b.paidOut), fmtBRL(b.reserved), el('strong', fmtBRL(b.available)),
          pay.perms.payoutRequest && b.available > 0 ? btn('Solicitar repasse', async () => {
            const res = await promptModal({
              el, btn,
              title: `Solicitar repasse · ${b.beneficiaryName}`,
              help: `Saldo disponível e conciliado: ${fmtBRL(b.available)} (${b.moduleLabel}). Dados bancários serão armazenados criptografados (AES-256-GCM).`,
              fields: [
                { name: 'amount', label: 'Valor do repasse (R$) *', value: (b.available / 100).toFixed(2).replace('.', ','), required: true },
                { name: 'bankDetails', label: 'Chave Pix ou dados bancários do beneficiário *', value: b.savedBankDetails || '', required: true, placeholder: 'Chave Pix / Banco / Agência / Conta' },
                { name: 'justification', label: 'Observação', value: `Repasse ${b.moduleLabel}` }
              ],
              confirmLabel: 'Solicitar repasse'
            });
            if (res) act({ action: 'admin_payment_payout_request', beneficiaryId: b.beneficiaryId, beneficiaryName: b.beneficiaryName, module: b.module, amount: res.amount, bankDetails: res.bankDetails, justification: res.justification }, 'Repasse solicitado; aguardando aprovação de outro responsável.');
          }, 'is-primary') : pill('Sem saldo livre', 'is-muted')
        ])
      ));
    }

    const pCard = el('section', undefined, 'adm-card');
    pCard.append(el('h3', `Histórico e fila de repasses (${pay.payouts.length})`));
    if (!pay.payouts.length) pCard.append(el('p', 'Nenhum repasse registrado ainda.', 'adm-empty'));
    else {
      pCard.append(table(
        ['Código', 'Beneficiário / Módulo', 'Valor', 'Dados bancários', 'Status', 'Solicitou / Aprovou / Executou', 'Ações'],
        pay.payouts.map(p => {
          const acts = el('div', undefined, 'adm-actions');
          if (p.status === 'requested' && pay.perms.payoutApprove) {
            const isSelf = p.requestedBy === pay.viewerId;
            const apBtn = btn(isSelf ? 'Aguarda 2º aprovador' : 'Aprovar', () => act({ action: 'admin_payment_payout_approve', payoutId: p.id, justification: 'Aprovado após conferência bancária' }, `Repasse ${p.payoutCode} aprovado.`), 'is-primary');
            if (isSelf) apBtn.disabled = true;
            acts.append(apBtn, btn('Recusar', async () => {
              const r = await promptModal({ el, btn, title: `Recusar repasse ${p.payoutCode}`, fields: [{ name: 'reason', label: 'Motivo *', type: 'textarea', required: true }], confirmLabel: 'Recusar', danger: true });
              if (r) act({ action: 'admin_payment_payout_reject', payoutId: p.id, reason: r.reason }, 'Repasse recusado.');
            }, 'is-danger-ghost'));
          }
          if (p.status === 'approved' && pay.perms.payoutExecute) {
            acts.append(btn('Concluir transferência', async () => {
              const r = await promptModal({
                el, btn,
                title: `Finalizar repasse manual · ${p.payoutCode}`,
                help: `Execute a transferência bancária de ${p.amountFormatted} para ${p.beneficiaryName} (${p.bankDetails}) e informe o comprovante.`,
                fields: [
                  { name: 'transferReceipt', label: 'ID / comprovante da transferência bancária *', required: true, placeholder: 'Ex.: E2EID / protocolo bancário' },
                  { name: 'justification', label: 'Observação', value: 'Transferência bancária manual concluída' }
                ],
                confirmLabel: 'Confirmar repasse pago'
              });
              if (r) act({ action: 'admin_payment_payout_complete', payoutId: p.id, transferReceipt: r.transferReceipt, justification: r.justification }, `Repasse ${p.payoutCode} concluído e lançado no livro financeiro.`);
            }, 'is-primary'));
          }
          return [
            el('code', p.payoutCode),
            `${p.beneficiaryName} · ${p.moduleLabel}`,
            p.amountFormatted,
            p.bankDetails || '—',
            pill(p.statusLabel, statusTone(p.status)),
            `${p.requestedByName}${p.approvedByName ? ` / ${p.approvedByName}` : ''}${p.executedByName ? ` / ${p.executedByName}` : ''}`,
            acts
          ];
        })
      ));
    }
    const regList = Array.isArray(pay.registeredPayoutAccounts) ? pay.registeredPayoutAccounts : [];
    const regCard = el('section', undefined, 'adm-card');
    regCard.append(
      el('h3', `Contas bancárias / PIX cadastradas pelas Páginas & Lojas (${regList.length})`),
      el('p', 'Lista todas as contas enviadas pelos administradores de Páginas/Lojas para recebimento de repasses, mesmo antes da primeira venda.', 'adm-muted')
    );
    if (!regList.length) regCard.append(el('p', 'Nenhuma Página/Loja cadastrou conta PIX ou bancária para repasses ainda.', 'adm-empty'));
    else {
      regCard.append(table(
        ['Página / Loja', 'Titular', 'CPF / CNPJ', 'Forma', 'Dados PIX / Bancários', 'Obs.', 'Atualizada em'],
        regList.map(r => [
          `${r.pageName}${r.shopEnabled ? '' : ' (Loja desativada)'}`,
          r.holderName || '—',
          el('code', r.holderDocument || '—'),
          pill(r.method === 'both' ? 'PIX + Banco' : r.method === 'bank' ? 'Banco' : 'PIX', 'is-ok'),
          r.summary,
          r.notes || '—',
          r.updatedAt ? `${fmtDate(r.updatedAt)} · ${r.updatedByName}` : '—'
        ])
      ));
    }
    body.append(regCard, benCard, pCard);
  }

  // 12. CONCILIAÇÃO BANCÁRIA
  else if (subTab === 'conciliacao') {
    const rec = pay.reconciliation;
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Saldo Livro (Banco Central)', rec.ledgerBankFormatted, 'Derivado de financial_ledger'),
      kpi('Saldo Calculado Extrato', rec.calculatedBankFormatted, `Entradas ${fmtBRL(rec.totalIn)} · Saídas ${fmtBRL(rec.totalOut)}`),
      kpi('Divergência', rec.divergenceFormatted, rec.divergenceAmount === 0 ? 'Sem divergências' : 'Requer justificativa e auditoria'),
      kpi('Pendências de extrato', `${rec.unidentifiedCount} não ident. · ${rec.duplicatesCount} dupl.`, `Tarifas bancárias: ${fmtBRL(rec.feesTotal)}`)
    );
    body.append(grid);

    if (pay.perms.reconcile) {
      const actBar = el('div', undefined, 'adm-actions pay-action-bar');
      actBar.append(
        btn('Abrir conciliação (Saldo inicial)', async () => {
          const r = await promptModal({
            el, btn,
            title: 'Abrir sessão de conciliação bancária',
            fields: [
              { name: 'periodLabel', label: 'Período (ex.: 2026-12) *', value: new Date().toISOString().slice(0, 7), required: true },
              { name: 'openingBalance', label: 'Saldo inicial do extrato bancário (R$) *', value: '0,00', required: true },
              { name: 'justification', label: 'Observação' }
            ],
            confirmLabel: 'Abrir conciliação'
          });
          if (r) act({ action: 'admin_payment_recon_open', periodLabel: r.periodLabel, openingBalance: r.openingBalance, justification: r.justification }, 'Conciliação aberta.');
        }, 'is-primary'),
        btn('Registrar lançamento bancário / tarifa', async () => {
          const r = await promptModal({
            el, btn,
            title: 'Registrar movimentação do extrato bancário',
            help: 'Tarifas bancárias e créditos não identificados geram lançamentos automáticos em partidas dobradas.',
            fields: [
              { name: 'entryKind', label: 'Tipo *', type: 'select', options: [['bank_fee', 'Tarifa bancária (saída)'], ['credit_unidentified', 'Crédito não identificado (entrada)'], ['credit_duplicate', 'Pagamento duplicado (entrada → devolução)'], ['payout_outflow', 'Transferência / saída bancária']] },
              { name: 'amount', label: 'Valor (R$) *', required: true, placeholder: 'Ex.: 12,50' },
              { name: 'bankRef', label: 'Referência / documento do extrato' },
              { name: 'description', label: 'Descrição *', required: true },
              { name: 'justification', label: 'Justificativa (auditoria)', type: 'textarea' }
            ],
            confirmLabel: 'Registrar lançamento'
          });
          if (r) act({ action: 'admin_payment_recon_entry', entryKind: r.entryKind, amount: r.amount, bankRef: r.bankRef, description: r.description, justification: r.justification }, 'Lançamento bancário registrado.');
        })
      );
      const openSess = rec.sessions.find(s => s.status === 'open');
      if (openSess) {
        actBar.append(btn(`Fechar conciliação (${openSess.period_label})`, async () => {
          const r = await promptModal({
            el, btn,
            title: `Fechar conciliação · ${openSess.period_label}`,
            help: `Saldo atual do livro: ${rec.ledgerBankFormatted}. Se houver diferença com o extrato final, a justificativa é obrigatória.`,
            fields: [
              { name: 'closingBankBalance', label: 'Saldo final do extrato bancário (R$) *', value: (rec.ledgerBankBalance / 100).toFixed(2).replace('.', ','), required: true },
              { name: 'justification', label: 'Justificativa (obrigatória em caso de divergência)', type: 'textarea' }
            ],
            confirmLabel: 'Fechar conciliação'
          });
          if (r) act({ action: 'admin_payment_recon_close', reconciliationId: openSess.id, closingBankBalance: r.closingBankBalance, justification: r.justification }, 'Conciliação fechada.');
        }));
      }
      body.append(actBar);
    }

    const sCard = el('section', undefined, 'adm-card');
    sCard.append(el('h3', 'Lançamentos de extrato bancário'));
    if (!rec.entries.length) sCard.append(el('p', 'Nenhum lançamento de extrato registrado ainda.', 'adm-empty'));
    else sCard.append(table(['Data', 'Tipo', 'Direção', 'Valor', 'Ref. Bancária', 'Descrição'], rec.entries.map(e => [e.bank_date || fmtDate(e.created_at), e.entry_kind, e.direction === 'in' ? 'Entrada' : 'Saída', fmtBRL(e.amount), e.bank_ref || '—', e.description])));
    body.append(sCard);
  }

  // 13. LIVRO FINANCEIRO (PARTIDAS DOBRADAS IMUTÁVEIS)
  else if (subTab === 'livro') {
    const balCard = el('section', undefined, 'adm-card');
    const head = el('div', undefined, 'pay-card-head');
    head.append(
      el('h3', `Balancete · Débitos ${fmtBRL(pay.trialBalance.totalDebits)} = Créditos ${fmtBRL(pay.trialBalance.totalCredits)}`),
      pill(pay.trialBalance.balanced ? 'Partidas dobradas OK' : 'Desbalanceado', pay.trialBalance.balanced ? 'is-ok' : 'is-danger')
    );
    if (pay.perms.reconcile) {
      head.append(btn('Lançar estorno / ajuste contábil', async () => {
        const opts = pay.accounts.map(a => [a.id, `${a.code} · ${a.name}`]);
        const r = await promptModal({
          el, btn,
          title: 'Lançamento contábil de estorno ou ajuste',
          help: 'Lançamentos confirmados nunca são excluídos (§5.4). Correções geram nova partida dobrada auditada.',
          fields: [
            { name: 'debitAccountId', label: 'Conta de Débito *', type: 'select', options: opts },
            { name: 'creditAccountId', label: 'Conta de Crédito *', type: 'select', options: opts },
            { name: 'amount', label: 'Valor (R$) *', required: true },
            { name: 'description', label: 'Descrição *', required: true },
            { name: 'justification', label: 'Justificativa obrigatória *', type: 'textarea', required: true }
          ],
          confirmLabel: 'Registrar partida dobrada'
        });
        if (r) act({ action: 'admin_payment_ledger_adjust', ...r }, 'Ajuste contabilizado no livro financeiro.');
      }));
    }
    balCard.append(head);
    balCard.append(table(
      ['Conta', 'Tipo', 'Módulo', 'Saldo disponível', 'Pendente', 'Reservado'],
      pay.balances.map(b => [`${b.code} · ${b.name}`, b.account_type, b.module, fmtBRL(b.available_amount), fmtBRL(b.pending_amount), fmtBRL(b.reserved_amount)])
    ));

    const lCard = el('section', undefined, 'adm-card');
    lCard.append(el('h3', `Diário imutável (${pay.ledger.length} lançamentos recentes)`));
    if (!pay.ledger.length) lCard.append(el('p', 'Nenhum lançamento contabilizado ainda.', 'adm-empty'));
    else lCard.append(table(['Data', 'Diário', 'Conta', 'D/C', 'Valor', 'Módulo', 'Descrição', 'Responsável'], pay.ledger.map(l => [fmtDate(l.created_at), el('code', l.journal_code), `${l.account_code} · ${l.account_name}`, pill(l.entry_type === 'debit' ? 'Débito' : 'Crédito', l.entry_type === 'debit' ? 'is-ok' : 'is-warn'), l.amountFormatted, l.module, l.description, l.createdByName])));
    body.append(balCard, lCard);
  }

  // 14. RELATÓRIOS & BACKUP/RESTAURAÇÃO
  else if (subTab === 'relatorios') {
    const rCard = el('section', undefined, 'adm-card');
    rCard.append(el('h3', 'Exportação de relatórios e prestação de contas (CSV)'));
    const expRow = el('div', undefined, 'adm-actions');
    for (const [kind, label] of [['transactions', 'Exportar Transações (.csv)'], ['ledger', 'Exportar Livro Financeiro (.csv)'], ['payouts', 'Exportar Repasses (.csv)']]) {
      const a = el('a', label, 'adm-btn'); a.href = `/internal/financial/export.csv?kind=${kind}`; a.download = `etnias-pagamentos-${kind}.csv`;
      expRow.append(a);
    }
    rCard.append(expRow);

    const bCard = el('section', undefined, 'adm-card');
    bCard.append(el('h3', 'Backup atômico e teste de integridade do banco financeiro (§13, §16)'), el('p', 'Executa VACUUM INTO isolado em payments.sqlite e valida PRAGMA integrity_check em modo somente leitura.', 'adm-muted'));
    if (pay.perms.settings) {
      bCard.append(btn('Executar backup + verificar restauração agora', () => act({ action: 'admin_payment_backup_verify' }, 'Backup financeiro gerado e integridade validada.'), 'is-primary'));
    }
    if (data.backup) {
      bCard.append(el('p', `Último backup validado: integridade=${data.backup.integrity} · tamanho=${Math.round((data.backup.sizeBytes || 0) / 1024)} KB · transações=${data.backup.counts?.payments ?? 0} · lançamentos=${data.backup.counts?.ledger ?? 0} · auditoria=${data.backup.counts?.auditLogs ?? 0}`, 'adm-pill is-ok'));
    }
    body.append(rCard, bCard);
  }

  // 15. AUDITORIA IMUTÁVEL
  else if (subTab === 'auditoria') {
    const aCard = el('section', undefined, 'adm-card');
    aCard.append(el('h3', `Trilha de auditoria financeira imutável (${pay.auditLogs.length})`), el('p', 'Protegida por triggers SQLite contra exclusão ou edição (§5.7).', 'adm-muted'));
    if (!pay.auditLogs.length) aCard.append(el('p', 'Sem registros de auditoria ou sem permissão payments_audit.', 'adm-empty'));
    else aCard.append(table(['Data', 'Admin / Usuário', 'Ação', 'Entidade', 'Justificativa', 'IP'], pay.auditLogs.map(a => [fmtDate(a.created_at), a.adminName, el('code', a.action), `${a.entity_type}:${String(a.entity_id || '').slice(0, 10)}`, a.justification || '—', a.ip_address || '—'])));
    body.append(aCard);
  }

  // 16. CONFIGURAÇÕES
  else if (subTab === 'configuracoes') {
    const cCard = el('section', undefined, 'adm-card');
    cCard.append(el('h3', 'Configurações da Conta Central e Pix (§5.8)'), el('p', 'Dados sensíveis (Chave Pix e Documento) são cifrados em repouso com AES-256-GCM. Deixe o campo com máscara para manter o valor atual.', 'adm-muted'));
    const f = el('form', undefined, 'org-form');
    const g = el('div', undefined, 'org-form-grid');
    const mkField = (label, name, val, type = 'text', placeholder = '') => {
      const l = el('label', label, 'org-field');
      const i = type === 'textarea' ? el('textarea') : el('input');
      if (type !== 'textarea') i.type = type; else i.rows = 3;
      i.name = name; i.value = val || ''; if (placeholder) i.placeholder = placeholder;
      l.append(i); return { l, i };
    };
    const fPixKey = mkField('Chave Pix da conta central (Etnias Tecnologia)', 'pixKey', pay.settings.pix_key || '', 'text', 'CNPJ, e-mail, telefone ou chave aleatória');
    const fPixType = el('label', 'Tipo da chave Pix', 'org-field');
    const pixTypeSel = el('select');
    [['cnpj', 'CNPJ'], ['email', 'E-mail'], ['phone', 'Telefone'], ['evp', 'Chave aleatória (EVP)']].forEach(([v, l]) => { const o = el('option', l); o.value = v; pixTypeSel.append(o); });
    pixTypeSel.value = pay.settings.pix_key_type || 'cnpj';
    fPixType.append(pixTypeSel);
    const fRecName = mkField('Identificação do recebedor (até 25 chars no BR Code)', 'receiverName', pay.settings.receiver_name || 'Etnias Tecnologia');
    const fRecCity = mkField('Cidade do recebedor (BR Code)', 'receiverCity', pay.settings.receiver_city || 'Brasilia');
    const fRecDoc = mkField('CNPJ / Documento do recebedor (cifrado)', 'receiverDocument', pay.settings.receiver_document || '');
    const fExp = mkField('Prazo de vencimento da cobrança (horas)', 'expirationHours', pay.settings.expiration_hours || '48', 'number');
    g.append(fPixKey.l, fPixType, fRecName.l, fRecCity.l, fRecDoc.l, fExp.l);

    const bankHeading = el('h4', 'Conta Bancária Oficial (Transferência / TED / Doações e Coleta)', 'adm-subhead');
    const bg = el('div', undefined, 'org-form-grid');
    const fBankCode = mkField('Código do banco (COMPE/ISPB)', 'bankCode', pay.settings.bank_code || '', 'text', 'Ex.: 0260');
    const fBankName = mkField('Instituição financeira / Banco', 'bankName', pay.settings.bank_name || '', 'text', 'Ex.: Nu Pagamentos S.A. - Instituição de Pagamento');
    const fBankAgency = mkField('Agência', 'bankAgency', pay.settings.bank_agency || '', 'text', 'Ex.: 0001');
    const fBankAccount = mkField('Conta (com dígito)', 'bankAccount', pay.settings.bank_account || '', 'text', 'Ex.: 800869156-0');
    const fBankType = mkField('Tipo de conta', 'bankAccountType', pay.settings.bank_account_type || 'Conta de Pagamento / Corrente', 'text', 'Ex.: Conta de Pagamento / Corrente');
    const fBankHolder = mkField('Favorecido / Titular da conta', 'bankHolderName', pay.settings.bank_holder_name || pay.settings.receiver_name || 'Etnias Tecnologia');
    bg.append(fBankCode.l, fBankName.l, fBankAgency.l, fBankAccount.l, fBankType.l, fBankHolder.l);

    const intlHeading = el('h4', 'Recebimento Internacional (PayPal USD / EUR / BRL · Stripe · SWIFT / IBAN)', 'adm-subhead');
    const ig = el('div', undefined, 'org-form-grid');
    const fPpUsd = mkField('Link PayPal em Dólar (USD)', 'intlPaypalUsdUrl', pay.settings.intl_paypal_usd_url || '', 'url', 'https://www.paypal.com/ncp/payment/...');
    const fPpEur = mkField('Link PayPal em Euro (EUR)', 'intlPaypalEurUrl', pay.settings.intl_paypal_eur_url || '', 'url', 'https://www.paypal.com/ncp/payment/...');
    const fPpBrl = mkField('Link PayPal em Real (BRL)', 'intlPaypalBrlUrl', pay.settings.intl_paypal_brl_url || '', 'url', 'https://www.paypal.com/ncp/payment/...');
    const fStripe = mkField('Link Stripe Internacional (opcional)', 'intlStripeUrl', pay.settings.intl_stripe_url || '', 'url', 'https://buy.stripe.com/...');
    const fWise = mkField('Link Wise / Remessa Online (opcional)', 'intlWiseUrl', pay.settings.intl_wise_url || '', 'url', 'https://wise.com/...');
    const fSwift = mkField('Código SWIFT / BIC (opcional)', 'intlSwiftBic', pay.settings.intl_swift_bic || '', 'text', 'Ex.: ...');
    const fIban = mkField('IBAN (opcional)', 'intlIban', pay.settings.intl_iban || '', 'text', 'Ex.: BR...');
    const fIntlBank = mkField('Banco / Intermediário Internacional (opcional)', 'intlBankName', pay.settings.intl_bank_name || '', 'text');
    ig.append(fPpUsd.l, fPpEur.l, fPpBrl.l, fStripe.l, fWise.l, fSwift.l, fIban.l, fIntlBank.l);
    const fIntlInst = mkField('Instruções internacionais (PT / EN)', 'intlInstructions', pay.settings.intl_instructions || '', 'textarea');

    const cardHeading = el('h4', 'Cartão de Crédito e Débito (Link de pagamento + comprovante) & Ciclo de Repasses', 'adm-subhead');
    const cg = el('div', undefined, 'org-form-grid');
    const fCardCredit = mkField('Link de pagamento — Cartão de Crédito', 'cardCreditUrl', pay.settings.card_credit_url || '', 'url', 'https://...');
    const fCardDebit = mkField('Link de pagamento — Cartão de Débito', 'cardDebitUrl', pay.settings.card_debit_url || '', 'url', 'https://...');
    const fPayoutDays = mkField('Dias oficiais de repasse no mês (ex.: 1,15)', 'payoutCycleDays', pay.settings.payout_cycle_days || '1,15', 'text', '1,15');
    cg.append(fCardCredit.l, fCardDebit.l, fPayoutDays.l);
    const fCardInst = mkField('Instruções para Cartão de Crédito/Débito', 'cardInstructions', pay.settings.card_instructions || '', 'textarea');

    const mpHeading = el('h4', 'Conta Oficial Mercado Pago / Mercado Livre (Mercado, Carteira, Planos e Coletas)', 'adm-subhead');
    const mpNote = el('p', 'Cadastre aqui a conta oficial do Mercado Livre / Mercado Pago da Etnias. Access Token e Webhook Secret são cifrados em repouso com AES-256-GCM e nunca são exibidos ao público.', 'adm-muted');
    const mpg = el('div', undefined, 'org-form-grid');
    const fMpLabel = mkField('Conta / E-mail oficial Mercado Livre · Mercado Pago', 'mpAccountLabel', pay.settings.mp_account_label || '', 'text', 'Ex.: financeiro@etnias.site ou CNPJ Etnias');
    const fMpModeWrap = el('label', 'Ambiente Mercado Pago', 'org-field');
    const mpModeSel = el('select');
    [['sandbox', 'Sandbox (Testes)'], ['production', 'Produção (Recebimento real)']].forEach(([v, l]) => { const o = el('option', l); o.value = v; mpModeSel.append(o); });
    mpModeSel.value = pay.settings.mp_mode === 'production' ? 'production' : 'sandbox';
    fMpModeWrap.append(mpModeSel);
    const fMpCheckout = mkField('Link oficial de pagamento Mercado Pago (HTTPS)', 'mpCheckoutUrl', pay.settings.mp_checkout_url || '', 'url', 'https://mpago.la/... ou https://link.mercadopago.com.br/...');
    const fMpPublicKey = mkField('Public Key (Chave pública Mercado Pago)', 'mpPublicKey', pay.settings.mp_public_key || '', 'text', 'APP_USR-... ou TEST-...');
    const fMpAccessToken = mkField('Access Token oficial (cifrado AES-256-GCM)', 'mpAccessToken', pay.settings.mp_access_token || '', 'text', 'APP_USR-... (deixe mascarado para manter)');
    const fMpWebhook = mkField('Webhook Secret / Assinatura (cifrado AES-256-GCM)', 'mpWebhookSecret', pay.settings.mp_webhook_secret || '', 'text', 'Segredo de validação de notificações');
    mpg.append(fMpLabel.l, fMpModeWrap, fMpCheckout.l, fMpPublicKey.l, fMpAccessToken.l, fMpWebhook.l);
    const fMpInst = mkField('Instruções exibidas para pagamento via Mercado Pago / Mercado Livre', 'mpInstructions', pay.settings.mp_instructions || '', 'textarea');

    let mpMods = { mercado: true, carteira: true, planos: true, coleta: true, eventos: true };
    try { mpMods = { ...mpMods, ...JSON.parse(pay.settings.mp_modules || '{}') }; } catch {}
    const mpModsRow = el('div', undefined, 'org-flags');
    const mkMpCk = (label, checked) => {
      const i = el('input'); i.type = 'checkbox'; i.checked = !!checked;
      const l = el('label', undefined, 'org-check'); l.append(i, el('span', label));
      return { i, l };
    };
    const ckMpMercado = mkMpCk('Mercado Pago no Mercado', mpMods.mercado !== false);
    const ckMpCarteira = mkMpCk('Mercado Pago na Carteira', mpMods.carteira !== false);
    const ckMpPlanos = mkMpCk('Mercado Pago nos Planos', mpMods.planos !== false);
    const ckMpColeta = mkMpCk('Mercado Pago em Coletas', mpMods.coleta !== false);
    const ckMpEventos = mkMpCk('Mercado Pago em Eventos', mpMods.eventos !== false);
    mpModsRow.append(ckMpMercado.l, ckMpCarteira.l, ckMpPlanos.l, ckMpColeta.l, ckMpEventos.l);

    const fInst = mkField('Instruções exibidas ao pagador na tela de pagamento', 'displayInstructions', pay.settings.display_instructions || '', 'textarea');

    let methods = { pix: true, transfer_manual: true, international: true, card: true, mercado_pago: pay.settings.mp_enabled === '1' };
    try { methods = { ...methods, ...JSON.parse(pay.settings.methods_enabled || '{}') }; } catch {}
    const mRow = el('div', undefined, 'org-flags');
    const ckPix = el('input'); ckPix.type = 'checkbox'; ckPix.checked = methods.pix !== false;
    const ckTr = el('input'); ckTr.type = 'checkbox'; ckTr.checked = methods.transfer_manual !== false;
    const ckCard = el('input'); ckCard.type = 'checkbox'; ckCard.checked = methods.card !== false;
    const ckMp = el('input'); ckMp.type = 'checkbox'; ckMp.checked = pay.settings.mp_enabled === '1' || !!methods.mercado_pago;
    const ckIntl = el('input'); ckIntl.type = 'checkbox'; ckIntl.checked = methods.international !== false;
    const lp1 = el('label', undefined, 'org-check'); lp1.append(ckPix, el('span', 'Pix central ativo'));
    const lp2 = el('label', undefined, 'org-check'); lp2.append(ckTr, el('span', 'Transferência bancária / Conta bancária ativa'));
    const lpCard = el('label', undefined, 'org-check'); lpCard.append(ckCard, el('span', 'Cartão de Crédito e Débito ativo'));
    const lpMp = el('label', undefined, 'org-check'); lpMp.append(ckMp, el('span', 'Mercado Pago / Mercado Livre ativo'));
    const lp3 = el('label', undefined, 'org-check'); lp3.append(ckIntl, el('span', 'Recebimento internacional ativo (PayPal USD/EUR/BRL)'));
    mRow.append(lp1, lp2, lpCard, lpMp, lp3);

    f.append(g, bankHeading, bg, mpHeading, mpNote, mpg, fMpInst.l, mpModsRow, cardHeading, cg, fCardInst.l, intlHeading, ig, fIntlInst.l, fInst.l, mRow);
    if (pay.perms.settings) {
      const saveBtn = el('button', 'Salvar configurações financeiras', 'adm-btn is-primary'); saveBtn.type = 'submit';
      f.onsubmit = e => {
        e.preventDefault();
        act({
          action: 'admin_payment_settings_save',
          pixKey: fPixKey.i.value.trim(),
          pixKeyType: pixTypeSel.value,
          receiverName: fRecName.i.value.trim(),
          receiverCity: fRecCity.i.value.trim(),
          receiverDocument: fRecDoc.i.value.trim(),
          bankCode: fBankCode.i.value.trim(),
          bankName: fBankName.i.value.trim(),
          bankAgency: fBankAgency.i.value.trim(),
          bankAccount: fBankAccount.i.value.trim(),
          bankAccountType: fBankType.i.value.trim(),
          bankHolderName: fBankHolder.i.value.trim(),
          mpEnabled: ckMp.checked,
          mpMode: mpModeSel.value,
          mpAccountLabel: fMpLabel.i.value.trim(),
          mpCheckoutUrl: fMpCheckout.i.value.trim(),
          mpPublicKey: fMpPublicKey.i.value.trim(),
          mpAccessToken: fMpAccessToken.i.value.trim(),
          mpWebhookSecret: fMpWebhook.i.value.trim(),
          mpInstructions: fMpInst.i.value.trim(),
          mpModules: {
            mercado: ckMpMercado.i.checked,
            carteira: ckMpCarteira.i.checked,
            planos: ckMpPlanos.i.checked,
            coleta: ckMpColeta.i.checked,
            eventos: ckMpEventos.i.checked
          },
          cardCreditUrl: fCardCredit.i.value.trim(),
          cardDebitUrl: fCardDebit.i.value.trim(),
          cardInstructions: fCardInst.i.value.trim(),
          payoutCycleDays: fPayoutDays.i.value.trim() || '1,15',
          intlPaypalUsdUrl: fPpUsd.i.value.trim(),
          intlPaypalEurUrl: fPpEur.i.value.trim(),
          intlPaypalBrlUrl: fPpBrl.i.value.trim(),
          intlStripeUrl: fStripe.i.value.trim(),
          intlWiseUrl: fWise.i.value.trim(),
          intlSwiftBic: fSwift.i.value.trim(),
          intlIban: fIban.i.value.trim(),
          intlBankName: fIntlBank.i.value.trim(),
          intlInstructions: fIntlInst.i.value.trim(),
          expirationHours: Number(fExp.i.value) || 48,
          displayInstructions: fInst.i.value.trim(),
          methodsEnabled: { pix: ckPix.checked, transfer_manual: ckTr.checked, card: ckCard.checked, international: ckIntl.checked, mercado_pago: ckMp.checked }
        }, 'Configurações de Etnias Pagamentos salvas.');
      };
      f.append(saveBtn);
    }
    cCard.append(f);
    body.append(cCard);
  }

  wrap.append(body);
  return wrap;
};
})();
