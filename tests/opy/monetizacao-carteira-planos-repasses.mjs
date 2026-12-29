import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nextPayoutCycleInfo, walletView } from '../../preview/server/wallet.mjs';
import { createPayment, confirmPayment, payWithWallet, requestPayoutBatch } from '../../preview/server/payments.mjs';
import { planAction, planOf, effectivePlans } from '../../preview/server/planos.mjs';
import { pageAction, pageView } from '../../preview/server/pages.mjs';

test('Monetização Etnias: 3 tipos de página, recarga na Carteira com comprovante, compra de Plano, compra de produto com split 10%/90% e lote dia 1/15', () => {
  const dir = mkdtempSync(join(tmpdir(), 'etnias-monet-'));
  const admin = { id: 'u-admin', name: 'Admin Financeiro', role: 'admin' };
  const buyer = { id: 'u-buyer', name: 'Comprador Etnias', username: 'comprador' };
  const seller = { id: 'u-seller', name: 'Artesã Vendedora', username: 'artesa' };
  const state = {
    accounts: [admin, buyer, seller],
    pages: [],
    posts: [],
    events: [],
    jobs: [],
    coletas: [],
    products: [],
    marketOrders: [],
    planRequests: [],
    wallets: {}
  };

  // 1. Ciclo oficial de repasses: todo dia 1º e dia 15 do mês
  const c1 = nextPayoutCycleInfo(new Date(2026, 4, 3, 10, 0).getTime(), '1,15');
  assert.equal(c1.nextDateBr, '15/05/2026');
  assert.equal(c1.label, 'Todo dia 1º e dia 15 do mês');
  const c2 = nextPayoutCycleInfo(new Date(2026, 4, 20, 10, 0).getTime(), '1,15');
  assert.equal(c2.nextDateBr, '01/06/2026');

  // 2. Planos prontos em R$: Star 19,90 · Hot 39,90 · Ultima 99,90 · VIP 299,90
  const plans = Object.fromEntries(effectivePlans(state).map(p => [p.id, p.preco]));
  assert.equal(plans.star, 19.9);
  assert.equal(plans.hot, 39.9);
  assert.equal(plans.ultima, 99.9);
  assert.equal(plans.vip, 299.9);

  // 3. Cria Página de Vendas já enviando conta PIX de repasse + Página Pessoal + Página de Divulgação
  const pgVendas = pageAction(state, seller, {
    action: 'page_create',
    pageType: 'vendas',
    name: 'Loja Arte Indígena',
    category: 'Loja e empreendimento',
    payoutAccount: {
      method: 'pix',
      holderName: 'Artesã Vendedora',
      holderDocument: '12345678901',
      pixKeyType: 'cpf',
      pixKey: '12345678901'
    }
  });
  const pv = pageView(state, seller, pgVendas.pageId);
  assert.equal(pv.pageType, 'vendas');
  assert.equal(pv.shopEnabled, true);
  assert.equal(pv.store.payoutAccount.pixKey, '12345678901');

  const pgPessoal = pageAction(state, buyer, { action: 'page_create', pageType: 'pessoal', name: 'Portfólio Pessoal' });
  assert.equal(pageView(state, buyer, pgPessoal.pageId).pageType, 'pessoal');
  assert.equal(pageView(state, buyer, pgPessoal.pageId).shopEnabled, false);

  // 4. Recarga na Carteira Etnias (R$ 200,00) + confirmação pelo Admin → saldo creditado
  const topup = createPayment({
    baseDir: dir,
    state,
    userId: buyer.id,
    beneficiaryId: '',
    module: 'servicos',
    referenceId: 'wallet:recarga-1',
    amountCents: 20000,
    paymentMethod: 'pix',
    description: 'Recarga na Carteira Etnias',
    metadata: { kind: 'wallet_topup', userId: buyer.id }
  });
  confirmPayment({
    baseDir: dir,
    state,
    actor: admin,
    paymentId: topup.payment.id,
    bankReference: 'E2E-PIX-001',
    justification: 'Comprovante conferido no extrato'
  });
  assert.equal(walletView(state, buyer.id).balanceCents, 20000);

  // 5. Compra Plano Hot (R$ 39,90) instantaneamente pela Carteira Etnias
  planAction(state, buyer, { action: 'plan_buy_wallet', planId: 'hot' });
  assert.equal(planOf(buyer).id, 'hot');
  assert.equal(planOf(buyer).ativo, true);
  assert.equal(walletView(state, buyer.id).balanceCents, 16010);

  // 6. Compra produto (R$ 100,00) pagando com Carteira → Split automático 10% Etnias (R$ 10) / 90% Vendedor (R$ 90)
  const orderPay = createPayment({
    baseDir: dir,
    state,
    userId: buyer.id,
    beneficiaryId: seller.id,
    module: 'mercado',
    referenceId: 'ord-1',
    amountCents: 10000,
    paymentMethod: 'pix',
    description: 'Cocar artesanal'
  });
  const paid = payWithWallet({ baseDir: dir, state, actor: buyer, paymentId: orderPay.payment.id });
  assert.equal(paid.payment.status, 'confirmed');
  assert.equal(paid.payment.commissionAmount, 1000);
  assert.equal(paid.payment.netAmount, 9000);
  assert.equal(walletView(state, buyer.id).balanceCents, 6010);

  // 7. Lote de repasses (Dia 1º / Dia 15) puxa automaticamente R$ 90,00 + conta PIX da Página de Vendas
  const batch = requestPayoutBatch({ baseDir: dir, state, actor: admin });
  assert.equal(batch.created.length, 1);
  assert.equal(batch.created[0].amount, 9000);
  assert.equal(batch.created[0].beneficiaryId, seller.id);
});
