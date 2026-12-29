import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoAdminAction, guardiaoAdminView } from '../../preview/server/guardiao.mjs';

test('Guardião Convite de Liderança: monta mensagem com PDF oficial, ficha de cadastro e link de retorno para o WhatsApp do Admin', () => {
  const admin = { id: 'u-admin', name: 'Admin Etnias', role: 'admin', phone: '+5511993252751' };
  const comum = { id: 'u-comum', name: 'Usuário Comum' };
  const state = {
    accounts: [admin, comum],
    guardiao: { denuncias: [], terras: [], povos: [], gestores: [], audit: [], pontos: [], trilhas: [], vegetacao: [] }
  };

  // Bloqueia usuário sem permissão
  assert.throws(
    () => guardiaoAdminAction(state, comum, {
      action: 'guardiao_admin_convite_lideranca',
      phone: '(91) 98888-7777'
    }),
    err => err.status === 403
  );

  // Bloqueia WhatsApp inválido
  assert.throws(
    () => guardiaoAdminAction(state, admin, {
      action: 'guardiao_admin_convite_lideranca',
      phone: '123'
    }),
    err => err.status === 400
  );

  // Envia convite com Guia de Lideranças + WhatsApp de retorno do Admin
  const res = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_convite_lideranca',
    phone: '(91) 98888-7777',
    nome: 'Cacique Aruã',
    territorio: 'TI Turiwara',
    pdfKey: 'guia',
    replyWhatsapp: '(11) 99325-2751',
    descricao: 'Convidamos você para proteger seu território no Guardião da Floresta.'
  });

  assert.equal(res.inviteDispatch.toPhone, '+5591988887777');
  assert.ok(res.inviteDispatch.text.includes('Guardiao-da-Floresta-Guia-Liderancas.pdf'));
  assert.ok(res.inviteDispatch.text.includes('Convidamos você para proteger seu território'));
  assert.ok(res.inviteDispatch.text.includes('https://wa.me/5511993252751?text='));
  assert.ok(res.inviteDispatch.waMeUrl.startsWith('https://wa.me/5591988887777?text='));

  const view = guardiaoAdminView(state, admin);
  assert.equal(view.convites.length, 1);
  assert.equal(view.convites[0].nome, 'Cacique Aruã');
  assert.equal(view.convites[0].phone, '+5591988887777');
});
