// Confirmar o e-mail por código deixa o e-mail confirmado, mesmo que o telefone tenha sido confirmado antes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { accountAction } from '../../preview/server/account.mjs';
import { issueCode } from '../../preview/server/recovery.mjs';

process.env.OPY_SESSION_SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';

const confirmar = dados => {
  const conta = { id: 'conta-1', username: 'ana', ...dados };
  const code = issueCode(conta, 'verify', process.env.OPY_SESSION_SECRET);
  accountAction({ accounts: [conta] }, conta, { action: 'contact_verify_confirm', code }, 's-1');
  return conta;
};

test('contato: o código recebido por e-mail marca o e-mail como confirmado', () => {
  assert.ok(confirmar({ googleKey: 'ana@exemplo.com', phone: '+5511987654321', phoneVerifiedAt: 1 }).emailVerifiedAt);
});

test('contato: o código recebido pelo telefone não marca o e-mail', () => {
  const conta = confirmar({ phone: '+5511987654321' });
  assert.equal(conta.contactVerified, true); assert.equal(conta.emailVerifiedAt, undefined);
});
