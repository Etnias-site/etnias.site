// Recuperação por WhatsApp: a tolerância ao 9º dígito só junta as duas formas do mesmo celular.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverRecoveryCode, issueRecoveryCode, verifyAndConsumeRecoveryCode } from '../../preview/server/recovery.mjs';

const env = { OPY_WHATSAPP_WAHA_URL: 'http://waha:3000', OPY_WHATSAPP_WAHA_KEY: 'x' };
const conta = (id, phone) => ({ id, name: id, phone, phoneVerifiedAt: 1 });
const pedir = (state, target) => issueRecoveryCode(state, { channel: 'whatsapp', target, env, now: 1000 }).deliver;
const usar = (state, target, code) => verifyAndConsumeRecoveryCode(state, { channel: 'whatsapp', target, code, now: 2000 }).id;
// WAHA falso: só os números de `existem` têm WhatsApp. Devolve os que foram procurados e o destino da mensagem.
const enviar = async (numero, existem) => {
  const procurados = [], enviados = [], deliver = pedir({ accounts: [conta('a', numero)] }, numero);
  await deliverRecoveryCode(deliver, { env, fetchImpl: async (url, opts) => {
    const phone = new URL(url).searchParams.get('phone');
    if (!phone) { enviados.push(JSON.parse(opts.body).chatId); return { ok: true, json: async () => ({}) }; }
    procurados.push(phone);
    return { ok: true, json: async () => (existem.includes(phone) ? { numberExists: true, chatId: `${phone}@c.us` } : { numberExists: false }) };
  } });
  return { procurados, enviados };
};

test('o fixo e o celular com os mesmos 8 dígitos são números diferentes', () => {
  for (const [daConta, outro] of [['+5511941234567', '(11) 4123-4567'], ['+551141234567', '(11) 94123-4567'], ['+5571922223333', '(71) 2222-3333'], ['+5571955556666', '(71) 5555-6666']]) {
    const state = { accounts: [conta('a', daConta)] };
    assert.equal(pedir(state, outro), null, `${outro} não é ${daConta}`);
    const dono = pedir(state, daConta); // controle: o próprio número continua a receber
    assert.equal(dono?.to, daConta);
    assert.throws(() => usar(state, outro, dono.code), { status: 400 }, 'o código só vale com o número que o recebeu');
    assert.equal(usar(state, daConta, dono.code), 'a');
  }
});

test('o mesmo celular com e sem o 9 continua a servir', () => {
  for (const d of [6, 7, 8, 9]) for (const [daConta, digitado] of [[`(91) ${d}123-4567`, `(91) 9${d}123-4567`], [`+55919${d}1234567`, `91 ${d}123-4567`]]) {
    const state = { accounts: [conta('a', daConta)] };
    assert.equal(usar(state, daConta, pedir(state, digitado)?.code), 'a', `${digitado} é ${daConta}`);
  }
});

test('se a conta trocar de número, o código do número antigo não serve', () => {
  const state = { accounts: [conta('a', '+5511941234567')] }, { code } = pedir(state, '+5511941234567');
  state.accounts[0].phone = '+5521987654321';
  assert.throws(() => usar(state, '+5521987654321', code), { status: 400 });
});

test('com duas contas, vale a que tem o número exato', () => {
  const antiga = conta('antiga', '(91) 8123-4567'), nova = conta('nova', '+5591981234567');
  for (const accounts of [[antiga, nova], [nova, antiga]]) for (const [digitado, id] of [['(91) 98123-4567', 'nova'], ['(91) 8123-4567', 'antiga']]) {
    const state = { accounts };
    assert.equal(usar(state, digitado, pedir(state, digitado).code), id);
  }
});

test('o código sai só para o número informado, nunca para o fixo ou o celular com os mesmos 8 dígitos', async () => {
  for (const [numero, outro] of [['551141234567', '5511941234567'], ['5511941234567', '551141234567'], ['557122223333', '5571922223333'], ['5571955556666', '557155556666']]) {
    assert.deepEqual(await enviar(`+${numero}`, [outro]), { procurados: [numero], enviados: [`${numero}@c.us`] });
  }
});

test('o mesmo celular é procurado com e sem o 9', async () => {
  for (const d of [6, 7, 8, 9]) {
    const sem = `5591${d}1234567`, com = `55919${d}1234567`;
    for (const [numero, outro] of [[sem, com], [com, sem]]) {
      assert.deepEqual(await enviar(`+${numero}`, [outro]), { procurados: [numero, outro], enviados: [`${outro}@c.us`] });
      assert.deepEqual(await enviar(`+${numero}`, [numero, outro]), { procurados: [numero], enviados: [`${numero}@c.us`] }); // a forma informada vem primeiro
    }
  }
});
