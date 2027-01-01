import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  createPayment,
  confirmPayment,
  payWithWallet,
  refundPayment,
  paymentsAdminView
} from '../../preview/server/payments.mjs';
import { closePaymentsDb } from '../../preview/server/payments-db.mjs';

test('pagamentos: carteira (2006) sem dupla contagem no Banco Central, doação ao Etnias (3003) separada e painel Destino & Carteiras', () => {
  const baseDir = mkdtempSync(join(tmpdir(), 'opy-pay-wallet-ledger-'));
  const prevAdminEnv = process.env.OPY_ADMIN_USERNAMES;
  process.env.OPY_ADMIN_USERNAMES = 'cacique';
  const admin = { id: 'adm-1', name: 'Cacique Admin', username: 'cacique', role: 'admin' };
  const buyer = { id: 'usr-1', name: 'Kauã Comprador', username: 'kaua' };
  const seller = { id: 'usr-2', name: 'Tainá Artesã', username: 'taina' };
  const state = {
    accounts: [admin, buyer, seller],
    wallets: {}
  };

  try {
    // 1. Recarga de Carteira R$ 100,00 via Pix -> deve ir para 2006 (Carteira), NÃO 3001 (Receita própria)
    const topup = createPayment({
      baseDir,
      state,
      userId: buyer.id,
      module: 'servicos',
      referenceId: 'wallet-topup-1',
      amountCents: 10000,
      description: 'Recarga na Carteira Etnias',
      metadata: { kind: 'wallet_topup' }
    });
    confirmPayment({
      baseDir,
      state,
      actor: admin,
      paymentId: topup.payment.id,
      bankReference: 'E2E-TOPUP-100',
      justification: 'Crédito conferido no extrato'
    });

    // 2. Compra no Mercado de R$ 60,00 paga com a Carteira (10% comissão = R$ 6,00, vendedor = R$ 54,00)
    const purchase = createPayment({
      baseDir,
      state,
      userId: buyer.id,
      beneficiaryId: seller.id,
      module: 'mercado',
      referenceId: 'order-1',
      amountCents: 6000,
      description: 'Cesto trançado',
      metadata: { kind: 'order' }
    });
    payWithWallet({ baseDir, state, actor: buyer, paymentId: purchase.payment.id });

    // 3. Doação institucional ao Etnias de R$ 50,00 -> deve ir para 3003 (Doações ao Etnias), separado de Coleta (2002)
    const donation = createPayment({
      baseDir,
      state,
      userId: buyer.id,
      module: 'coleta',
      referenceId: 'doar-etnias',
      amountCents: 5000,
      description: 'Apoio institucional ao Etnias',
      metadata: { kind: 'doacao_etnias', isInstitutional: true }
    });
    confirmPayment({
      baseDir,
      state,
      actor: admin,
      paymentId: donation.payment.id,
      bankReference: 'E2E-DOACAO-50',
      justification: 'Doação conferida'
    });

    // 4. Coleta para projeto de terceiro de R$ 30,00 -> deve ir para 2002 (Projetos a destinar)
    const coleta = createPayment({
      baseDir,
      state,
      userId: buyer.id,
      beneficiaryId: seller.id,
      module: 'coleta',
      referenceId: 'campanha-aldeia-1',
      amountCents: 3000,
      description: 'Apoio à casa de farinha'
    });
    confirmPayment({
      baseDir,
      state,
      actor: admin,
      paymentId: coleta.payment.id,
      bankReference: 'E2E-COLETA-30',
      justification: 'Coleta conferida'
    });

    const view = paymentsAdminView({ baseDir, state, actor: admin });
    assert.equal(view.trialBalance.balanced, true, 'partidas dobradas equilibradas');

    const mc = view.moneyControl;
    // Banco Central = 100 (recarga) + 50 (doação) + 30 (coleta) = R$ 180,00 (SEM duplicar os R$ 60 da compra via carteira!)
    assert.equal(mc.bankBalanceCents, 18000, 'Banco Central não duplica gastos feitos com saldo da carteira');
    // Carteira restante = 100 - 60 = R$ 40,00
    assert.equal(mc.walletsTotalCents, 4000, 'saldo nas carteiras dos usuários = R$ 40,00');
    assert.equal(mc.walletsLedgerCents, 4000, 'conta 2006 no livro = R$ 40,00');
    // Doações ao Etnias = R$ 50,00
    assert.equal(mc.donationsTotalCents, 5000, 'conta 3003 Doações ao Etnias = R$ 50,00');
    // Receita livre do Etnias = R$ 50 (doação) + R$ 6 (comissão) + R$ 0 (receita própria) = R$ 56,00
    assert.equal(mc.etniasOwnRevenueCents, 5600, 'Receita livre do Etnias = Doações + Comissões + Planos/Serviços');
    // Terceiros + Carteiras = R$ 40 (carteira) + R$ 54 (vendedor) + R$ 30 (coleta) = R$ 124,00
    assert.equal(mc.thirdPartyTotalCents, 12400, 'Obrigações com usuários e terceiros = R$ 124,00');
    // Soma bate 100%: 124 + 56 = 180 (Banco Central)
    assert.equal(mc.thirdPartyTotalCents + mc.etniasOwnRevenueCents, mc.bankBalanceCents);

    // Painel de carteiras lista o comprador com extrato
    assert.equal(mc.wallets.length, 1);
    assert.equal(mc.wallets[0].userId, buyer.id);
    assert.equal(mc.wallets[0].balanceCents, 4000);
    assert.equal(mc.wallets[0].recentEntries.length, 2);

    // Rastreamento Origem -> Destino
    const byCode = new Map(mc.recentFlows.map(f => [f.transactionCode, f]));
    assert.equal(byCode.get(topup.payment.transactionCode).destinationLabel, 'Carteira do usuário');
    assert.equal(byCode.get(purchase.payment.transactionCode).sourceLabel, 'Saldo da Carteira');
    assert.equal(byCode.get(purchase.payment.transactionCode).destinationLabel, 'Vendedor (Mercado)');
    assert.equal(byCode.get(donation.payment.transactionCode).destinationLabel, 'Doação ao Etnias');
    assert.equal(byCode.get(coleta.payment.transactionCode).destinationLabel, 'Coleta / Projeto');

    // 5. Estorno de compra paga com carteira devolve saldo à carteira (2006) sem mexer no Banco Central (1001)
    refundPayment({
      baseDir,
      state,
      actor: admin,
      paymentId: purchase.payment.id,
      justification: 'Cancelamento acordado com comprador'
    });
    const afterRefund = paymentsAdminView({ baseDir, state, actor: admin });
    assert.equal(afterRefund.trialBalance.balanced, true, 'estorno via carteira mantém partidas dobradas equilibradas');
    assert.equal(afterRefund.moneyControl.bankBalanceCents, 18000, 'estorno de carteira não retira dinheiro do Banco Central');
    assert.equal(afterRefund.moneyControl.walletsTotalCents, 10000, 'saldo volta para a carteira do usuário');
    assert.equal(afterRefund.moneyControl.walletsLedgerCents, 10000, 'conta 2006 volta para R$ 100,00');
  } finally {
    if (prevAdminEnv === undefined) delete process.env.OPY_ADMIN_USERNAMES;
    else process.env.OPY_ADMIN_USERNAMES = prevAdminEnv;
    closePaymentsDb(baseDir);
    try { rmSync(baseDir, { recursive: true, force: true }); } catch {}
  }
});
