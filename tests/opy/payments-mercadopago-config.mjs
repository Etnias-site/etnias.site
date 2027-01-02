import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  savePaymentSettings,
  paymentsAdminView,
  publicReceivingMethodsView
} from '../../preview/server/payments.mjs';
import { closePaymentsDb, getPaymentsDb, getSetting } from '../../preview/server/payments-db.mjs';

test('pagamentos: cadastro oficial Mercado Pago / Mercado Livre com criptografia AES-256-GCM e sem vazamento público', () => {
  const baseDir = mkdtempSync(join(tmpdir(), 'opy-pay-mp-'));
  const prevAdminEnv = process.env.OPY_ADMIN_USERNAMES;
  process.env.OPY_ADMIN_USERNAMES = 'cacique';
  const admin = { id: 'adm-1', name: 'Cacique Admin', username: 'cacique', role: 'admin' };
  const state = { accounts: [admin], wallets: {} };

  try {
    // Rejeita link não-HTTPS
    assert.throws(() => savePaymentSettings({
      baseDir,
      state,
      actor: admin,
      body: { mpCheckoutUrl: 'http://inseguro.example/pagar' }
    }), err => err.status === 400);

    savePaymentSettings({
      baseDir,
      state,
      actor: admin,
      body: {
        mpEnabled: true,
        mpMode: 'production',
        mpAccountLabel: 'financeiro@etnias.site',
        mpCheckoutUrl: 'https://link.mercadopago.com.br/etniastecnologia',
        mpPublicKey: 'APP_USR-11111111-2222-3333-4444-555555555555',
        mpAccessToken: 'APP_USR-SECRET-TOKEN-99999999',
        mpWebhookSecret: 'whsec_mercadopago_segredo_123',
        mpInstructions: 'Pague pela conta oficial Mercado Pago da Etnias.',
        mpModules: { mercado: true, carteira: true, planos: true, coleta: true, eventos: false },
        methodsEnabled: { pix: true, transfer_manual: true, card: true, international: true, mercado_pago: true }
      }
    });

    // Verifica criptografia em repouso no SQLite
    const { db } = getPaymentsDb(baseDir);
    const rawToken = db.prepare("SELECT setting_value FROM payment_settings WHERE setting_name = 'mp_access_token'").get().setting_value;
    const rawWebhook = db.prepare("SELECT setting_value FROM payment_settings WHERE setting_name = 'mp_webhook_secret'").get().setting_value;
    assert.ok(rawToken.startsWith('enc:v1:'), 'Access Token cifrado em repouso com AES-256-GCM');
    assert.ok(rawWebhook.startsWith('enc:v1:'), 'Webhook Secret cifrado em repouso com AES-256-GCM');
    assert.equal(getSetting(db, 'mp_access_token', 'geral'), 'APP_USR-SECRET-TOKEN-99999999');

    // Painel Admin mascara segredos e sinaliza configurado
    const adm = paymentsAdminView({ baseDir, state, actor: admin });
    assert.equal(adm.mercadoPagoConfigured, true);
    assert.ok(adm.settings.mp_access_token.includes('•••'), 'Access Token mascarado na tela do Admin');
    assert.ok(adm.settings.mp_webhook_secret.includes('•••'), 'Webhook Secret mascarado na tela do Admin');

    // Visão pública expõe apenas dados seguros, nunca os segredos
    const pub = publicReceivingMethodsView({ baseDir });
    assert.equal(pub.mercadoPago.enabled, true);
    assert.equal(pub.mercadoPago.configured, true);
    assert.equal(pub.mercadoPago.hasApiCredentials, true);
    assert.equal(pub.mercadoPago.mode, 'production');
    assert.equal(pub.mercadoPago.checkoutUrl, 'https://link.mercadopago.com.br/etniastecnologia');
    assert.equal(pub.mercadoPago.modules.mercado, true);
    assert.equal(pub.mercadoPago.modules.carteira, true);
    assert.equal(pub.mercadoPago.modules.planos, true);
    assert.equal(pub.mercadoPago.modules.eventos, false);
    assert.equal('accessToken' in pub.mercadoPago, false);
    assert.equal('webhookSecret' in pub.mercadoPago, false);
  } finally {
    if (prevAdminEnv === undefined) delete process.env.OPY_ADMIN_USERNAMES;
    else process.env.OPY_ADMIN_USERNAMES = prevAdminEnv;
    closePaymentsDb(baseDir);
    try { rmSync(baseDir, { recursive: true, force: true }); } catch {}
  }
});
