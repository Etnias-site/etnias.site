import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAlertRecipients } from '../../preview/server/guardiao-alerts.mjs';

test('Guardião Alertas Isolamento: nunca envia WhatsApp para liderança de outro território (mesmo povo, mesma org, fora de área ou sobreposição)', () => {
  const state = {
    accounts: [
      { id: 'u-admin', name: 'Admin Geral', phone: '+5511999990000' },
      { id: 'u-t1', name: 'Liderança TI A', phone: '+5591981111111' },
      { id: 'u-t2', name: 'Liderança TI B (mesmo povo)', phone: '+5591982222222' },
      { id: 'u-org-t2', name: 'Liderança TI B (mesma org)', phone: '+5591983333333' },
      { id: 'u-outro', name: 'Liderança Outro Povo', phone: '+5592984444444' },
    ],
    guardiao: {
      gestores: [
        { id: 'g-t1', userId: 'u-t1', nomeCompleto: 'Liderança TI A', funcao: 'lideranca', povoId: 'povo-x', organizacaoId: 'org-1', territoriosIds: ['terra-a'], status: 'ativo', notificarWhatsapp: true },
        { id: 'g-t2', userId: 'u-t2', nomeCompleto: 'Liderança TI B', funcao: 'lideranca', povoId: 'povo-x', territoriosIds: ['terra-b'], status: 'ativo', notificarWhatsapp: true },
        { id: 'g-org-t2', userId: 'u-org-t2', nomeCompleto: 'Liderança Org TI B', funcao: 'lideranca', organizacaoId: 'org-1', territoriosIds: ['terra-b'], status: 'ativo', notificarWhatsapp: true },
        { id: 'g-outro', userId: 'u-outro', nomeCompleto: 'Liderança Outro', funcao: 'lideranca', povoId: 'povo-y', territoriosIds: ['terra-c'], status: 'ativo', notificarWhatsapp: true },
      ],
    },
  };
  const env = { OPY_ADMIN_IDS: 'u-admin' };

  // 1. Denúncia dentro de terra-a: só Admin Geral + Liderança TI A recebem (TI B mesmo povo/org e Outro Povo NÃO recebem)
  const recA = resolveAlertRecipients(
    state,
    { id: 'd1', terraId: 'terra-a', povoId: 'povo-x', organizacaoId: 'org-1', roteamentoStatus: 'encaminhada_povo' },
    { terraId: 'terra-a', povoId: 'povo-x', roteamentoStatus: 'encaminhada_povo' },
    env
  );
  assert.deepEqual(recA.whatsapps.map(x => x.phone).sort(), ['+5511999990000', '+5591981111111']);

  // 2. Denúncia fora de área cadastrada (pendente_admin): nenhuma liderança territorial recebe, só Admin Geral
  const recFora = resolveAlertRecipients(
    state,
    { id: 'd2', terraId: '', povoId: '', organizacaoId: 'org-1', roteamentoStatus: 'pendente_admin' },
    { terraId: '', povoId: '', roteamentoStatus: 'pendente_admin' },
    env
  );
  assert.deepEqual(recFora.whatsapps.map(x => x.phone), ['+5511999990000']);

  // 3. Denúncia em sobreposição territorial: nenhuma liderança recebe antes do encaminhamento do Admin Geral
  const recSob = resolveAlertRecipients(
    state,
    { id: 'd3', terraId: '', povoId: '', roteamentoStatus: 'sobreposicao' },
    { terraId: '', povoId: '', roteamentoStatus: 'sobreposicao' },
    env
  );
  assert.deepEqual(recSob.whatsapps.map(x => x.phone), ['+5511999990000']);
});
