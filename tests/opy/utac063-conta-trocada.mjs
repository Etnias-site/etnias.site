// A página diz de que conta é o texto (meKey). Se a sessão já é de outra, o servidor recusa e não grava nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chatAction } from '../../preview/server/chat.mjs';

const ana = { id: 'a1', name: 'Ana' }, beto = { id: 'b1', name: 'Beto' }, caio = { id: 'c1', name: 'Caio' };
const estado = () => ({ accounts: [ana, beto, caio], dms: [], friends: { 'id:a1': ['id:b1'], 'id:c1': ['id:b1'], 'id:b1': ['id:a1', 'id:c1'] } });
const envia = (s, quem, extra) => chatAction(s, quem, { action: 'dm', toKey: 'id:b1', text: 'da ana', clientId: randomUUID(), ...extra });

test('dm: texto de uma conta não é gravado em nome de outra', () => {
  const s = estado();
  for (const meKey of ['id:a1', '', null, 'id:']) assert.throws(() => envia(s, caio, { meKey }), e => e.status === 412);
  assert.equal(s.dms.length, 0);
  envia(s, ana, { meKey: 'id:a1' }); assert.equal(s.dms[0].fromKey, 'id:a1');
  envia(s, caio, {}); assert.equal(s.dms[1].fromKey, 'id:c1', 'sem meKey (página antiga, outros módulos) continua a funcionar');
  assert.ok(!('meKey' in s.dms[0]), 'o campo não fica gravado');
});
