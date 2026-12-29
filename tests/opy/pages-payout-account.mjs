import test from 'node:test';
import assert from 'node:assert/strict';
import { pageAction, pageView } from '../../preview/server/pages.mjs';

function makeState() {
  return {
    accounts: [
      { id: 'u-owner', name: 'Artesã Turiwara', username: 'artesa' },
      { id: 'u-visitor', name: 'Visitante', username: 'visitante' },
    ],
    pages: [
      {
        id: 'pg-loja',
        ownerId: 'u-owner',
        name: 'Loja Artesanato Vivo',
        category: 'Loja e empreendimento',
        status: 'aprovada',
        shopEnabled: true,
        followers: [{ id: 'u-owner', at: 1 }],
        roles: {},
        createdAt: 1,
      },
      {
        id: 'pg-normal',
        ownerId: 'u-owner',
        name: 'Coletivo Cultural',
        category: 'Projeto cultural',
        status: 'aprovada',
        shopEnabled: false,
        followers: [{ id: 'u-owner', at: 1 }],
        roles: {},
        createdAt: 1,
      },
    ],
    posts: [],
    events: [],
    jobs: [],
    coletas: [],
    products: [],
  };
}

test('Páginas de venda: cadastra conta PIX/bancária para repasse do Etnias e mantém dados privados para equipe', () => {
  const state = makeState();
  const owner = state.accounts[0];
  const visitor = state.accounts[1];

  // Bloqueia página que não é loja
  assert.throws(
    () => pageAction(state, owner, {
      action: 'page_payout_account_save',
      pageId: 'pg-normal',
      method: 'pix',
      holderName: 'Artesã Turiwara',
      holderDocument: '12345678901',
      pixKeyType: 'cpf',
      pixKey: '12345678901',
    }),
    err => err.status === 400
  );

  // Bloqueia visitante sem permissão
  assert.throws(
    () => pageAction(state, visitor, {
      action: 'page_payout_account_save',
      pageId: 'pg-loja',
      method: 'pix',
      holderName: 'Visitante',
      holderDocument: '12345678901',
      pixKeyType: 'cpf',
      pixKey: '12345678901',
    }),
    err => err.status === 403
  );

  // Salva PIX + Conta Bancária na página de venda
  const res = pageAction(state, owner, {
    action: 'page_payout_account_save',
    pageId: 'pg-loja',
    method: 'both',
    holderName: 'Associação Artesanato Vivo',
    holderDocument: '12.345.678/0001-99',
    pixKeyType: 'cnpj',
    pixKey: '12345678000199',
    bankName: 'Banco do Brasil (001)',
    agency: '1234-5',
    accountNumber: '98765-4',
    accountType: 'corrente',
    notes: 'Repasse semanal',
  });

  assert.equal(res.payoutAccount.method, 'both');
  assert.equal(res.payoutAccount.holderDocument, '12345678000199');
  assert.equal(res.payoutAccount.pixKey, '12345678000199');
  assert.equal(res.payoutAccount.bankName, 'Banco do Brasil (001)');

  // Dona da página vê a conta cadastrada em pageView
  const ownerView = pageView(state, owner, 'pg-loja');
  assert.equal(ownerView.store.payoutAccount.pixKey, '12345678000199');
  assert.equal(ownerView.store.payoutAccount.accountNumber, '98765-4');

  // Visitante NUNCA vê dados bancários/PIX da loja
  const visitorView = pageView(state, visitor, 'pg-loja');
  assert.equal(visitorView.store.payoutAccount, undefined);
});
