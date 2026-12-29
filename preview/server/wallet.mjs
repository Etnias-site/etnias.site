// Carteira Etnias — saldo interno gerido pelo Painel Admin com confirmação de comprovante,
// usado para comprar Planos do Etnias (ativação imediata) e Produtos do Mercado (com split automático).
import { randomUUID } from 'node:crypto';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function formatBRL(cents) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(cents) || 0) / 100);
}

export function ensureWallet(state, userId) {
  if (!state || !userId) return { balanceCents: 0, entries: [] };
  state.wallets ||= {};
  if (!state.wallets[userId] || typeof state.wallets[userId] !== 'object') {
    state.wallets[userId] = { balanceCents: 0, entries: [] };
  }
  const w = state.wallets[userId];
  w.balanceCents = Math.max(0, Math.round(Number(w.balanceCents) || 0));
  if (!Array.isArray(w.entries)) w.entries = [];
  return w;
}

export function creditWallet(state, userId, amountCents, {
  description = 'Recarga na Carteira Etnias',
  refType = 'wallet_topup',
  refId = '',
  byId = '',
  byName = '',
  now = Date.now()
} = {}) {
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'Valor de crédito inválido.');
  const w = ensureWallet(state, userId);
  if (refId && w.entries.some(e => e.type === 'credit' && e.refId === refId)) {
    return { balanceCents: w.balanceCents, duplicate: true };
  }
  w.balanceCents += amt;
  const entry = {
    id: randomUUID(),
    type: 'credit',
    amountCents: amt,
    amountFormatted: formatBRL(amt),
    balanceAfterCents: w.balanceCents,
    description: String(description || 'Crédito na Carteira').slice(0, 200),
    refType: String(refType || 'wallet_topup'),
    refId: String(refId || ''),
    byId: String(byId || ''),
    byName: String(byName || ''),
    at: now
  };
  w.entries.unshift(entry);
  if (w.entries.length > 150) w.entries.length = 150;
  return { balanceCents: w.balanceCents, entry, duplicate: false };
}

export function debitWallet(state, userId, amountCents, {
  description = 'Compra com Carteira Etnias',
  refType = 'purchase',
  refId = '',
  byId = '',
  byName = '',
  now = Date.now()
} = {}) {
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'Valor de débito inválido.');
  const w = ensureWallet(state, userId);
  if (w.balanceCents < amt) {
    fail(400, `Saldo insuficiente na Carteira Etnias (disponível: ${formatBRL(w.balanceCents)}; necessário: ${formatBRL(amt)}). Adicione saldo em Configurações → Pagamentos.`);
  }
  w.balanceCents -= amt;
  const entry = {
    id: randomUUID(),
    type: 'debit',
    amountCents: amt,
    amountFormatted: formatBRL(amt),
    balanceAfterCents: w.balanceCents,
    description: String(description || 'Compra com Carteira').slice(0, 200),
    refType: String(refType || 'purchase'),
    refId: String(refId || ''),
    byId: String(byId || ''),
    byName: String(byName || ''),
    at: now
  };
  w.entries.unshift(entry);
  if (w.entries.length > 150) w.entries.length = 150;
  return { balanceCents: w.balanceCents, entry };
}

export function walletView(state, userId) {
  const w = ensureWallet(state, userId);
  return {
    balanceCents: w.balanceCents,
    balanceFormatted: formatBRL(w.balanceCents),
    entries: w.entries.slice(0, 50).map(e => ({
      ...e,
      amountFormatted: e.amountFormatted || formatBRL(e.amountCents),
      balanceAfterFormatted: formatBRL(e.balanceAfterCents)
    }))
  };
}

export function nextPayoutCycleInfo(now = Date.now(), daysRaw = '1,15') {
  const parsed = String(daysRaw || '1,15')
    .split(',')
    .map(s => Math.max(1, Math.min(28, Math.floor(Number(s.trim()) || 0))))
    .filter(Boolean)
    .sort((a, b) => a - b);
  const days = parsed.length ? [...new Set(parsed)] : [1, 15];
  const d = new Date(now);
  const y = d.getFullYear(), m = d.getMonth(), today = d.getDate();
  let targetDay = days.find(day => day >= today);
  let targetMonth = m;
  let targetYear = y;
  if (targetDay === undefined) {
    targetDay = days[0];
    targetMonth = m + 1;
    if (targetMonth > 11) { targetMonth = 0; targetYear += 1; }
  }
  const target = new Date(targetYear, targetMonth, targetDay, 12, 0, 0, 0);
  const nextDateBr = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(target);
  const label = days.length === 2 && days[0] === 1 && days[1] === 15
    ? 'Todo dia 1º e dia 15 do mês'
    : `Dias ${days.join(' e ')} de cada mês`;
  return { days, nextDateTs: target.getTime(), nextDateBr, label };
}
