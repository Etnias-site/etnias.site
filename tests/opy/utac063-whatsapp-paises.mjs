// O WhatsApp recebe o número tal como a pessoa o cadastrou, em todos os países da lista. Só o número nacional do Brasil leva o 55.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, normalizePhone } from '../../preview/server/phone.mjs';
import { phoneToChatId } from '../../preview/server/whatsapp.mjs';
import { deliverRecoveryCode, issueRecoveryCode } from '../../preview/server/recovery.mjs';

const env = { OPY_WHATSAPP_WAHA_URL: 'http://waha:3000', OPY_WHATSAPP_WAHA_KEY: 'x' };
const paises = COUNTRIES.filter(c => c.dial);

test('com o código do país, o número não muda, em todos os países e tamanhos', () => {
  assert.ok(paises.length >= 30);
  for (const c of paises) for (let len = c.min; len <= c.max; len++) for (let d = 1; d <= 9; d++) {
    const digitos = `${c.dial}${d}1${'9'.repeat(len - 2)}`, nome = `${c.name}, ${digitos}`;
    assert.equal(phoneToChatId(`+${digitos}`), `${digitos}@c.us`, nome);
    if (digitos.length >= 10) assert.equal(phoneToChatId(`00${digitos}`), `${digitos}@c.us`, `${nome} com 00`);
  }
  for (const escrito of ['+51 912 345 678', '(+51) 912-345-678', ' +51912345678', '00 51 912345678']) assert.equal(phoneToChatId(escrito), '51912345678@c.us', escrito);
});

test('sem o código do país, o número é do Brasil e leva o 55', () => {
  for (const [escrito, chat] of [['(11) 98765-4321', '5511987654321'], ['11987654321', '5511987654321'], ['1141234567', '551141234567'], ['51912345678', '5551912345678'], ['5511987654321', '5511987654321'], ['+55 (11) 98765-4321', '5511987654321']]) assert.equal(phoneToChatId(escrito), `${chat}@c.us`, escrito);
  for (const curto of ['', '12345', '+5511', '00']) assert.throws(() => phoneToChatId(curto), { status: 400 }, curto);
});

test('o código de recuperação sai para o número da conta, em todos os países', async () => {
  for (const c of paises) {
    const { e164 } = normalizePhone(c.placeholder.replace(/9?0000-0000$/, '91234-5678'), c.code), procurados = [], enviados = [];
    const { deliver } = issueRecoveryCode({ accounts: [{ id: 'a', name: 'a', phone: e164, phoneVerifiedAt: 1 }] }, { channel: 'whatsapp', target: e164, env, now: 1000 });
    if (e164.length < 11) continue; // menos de 10 dígitos: o módulo do WhatsApp recusa
    await deliverRecoveryCode(deliver, { env, fetchImpl: async (url, opts) => {
      const phone = new URL(url).searchParams.get('phone');
      if (phone) { procurados.push(phone); return { ok: true, json: async () => ({ numberExists: true, chatId: `${phone}@c.us` }) }; }
      enviados.push(JSON.parse(opts.body).chatId); return { ok: true, json: async () => ({}) };
    } });
    assert.deepEqual({ procurados, enviados }, { procurados: [e164.slice(1)], enviados: [`${e164.slice(1)}@c.us`] }, c.name);
  }
});
