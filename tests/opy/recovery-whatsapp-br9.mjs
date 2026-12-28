import test from 'node:test';
import assert from 'node:assert/strict';
import { issueRecoveryCode, verifyAndConsumeRecoveryCode, deliverRecoveryCode } from '../../preview/server/recovery.mjs';

test('recuperação por WhatsApp aceita variação do 9º dígito brasileiro (10 vs 11 dígitos)', async () => {
  const env = { OPY_WHATSAPP_WAHA_URL: 'http://waha:3000', OPY_WHATSAPP_WAHA_KEY: 'secret' };
  const state = {
    accounts: [
      { id: 'acc-br-legacy', name: 'Karuã', phone: '(91) 8123-4567', legacyId: 42 }
    ]
  };
  const issued = issueRecoveryCode(state, {
    channel: 'whatsapp',
    target: '(91) 98123-4567',
    country: 'BR',
    env,
    now: 1000
  });
  assert.ok(issued.deliver, 'conta legada sem 9º dígito deve ser encontrada quando usuário informa com 9º dígito');
  assert.equal(issued.deliver.to, '+5591981234567');

  const sent = [];
  const fakeFetch = async (url, opts) => {
    if (String(url).includes('/api/contacts/check-exists')) {
      return { ok: true, json: async () => ({ numberExists: true, chatId: '559181234567@c.us' }) };
    }
    sent.push({ url: String(url), body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ id: 'msg-1' }) };
  };
  const delivery = await deliverRecoveryCode(issued.deliver, { env, fetchImpl: fakeFetch });
  assert.equal(delivery.delivered, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.chatId, '559181234567@c.us');

  // Confirma que a verificação aceita o mesmo número sem o 9º dígito também.
  const account = verifyAndConsumeRecoveryCode(state, {
    channel: 'whatsapp',
    target: '91 8123-4567',
    country: 'BR',
    code: issued.deliver.code,
    now: 2000
  });
  assert.equal(account.id, 'acc-br-legacy');
});

test('recuperação por WhatsApp não confunde números brasileiros diferentes', () => {
  const env = { OPY_WHATSAPP_WAHA_URL: 'http://waha:3000' };
  const state = {
    accounts: [
      { id: 'acc-1', name: 'A', phone: '+5591981234567', phoneVerifiedAt: '2026-01-01T00:00:00Z' }
    ]
  };
  const issued = issueRecoveryCode(state, {
    channel: 'whatsapp',
    target: '+5591981234568',
    country: 'BR',
    env,
    now: 1000
  });
  assert.equal(issued.deliver, null);
});
