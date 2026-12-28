import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAlertRecipients } from '../../preview/server/guardiao-alerts.mjs';

test('Guardião Alertas: inclui automaticamente admins gerais da plataforma (OPY_ADMIN_IDS e role=admin) sem duplicar', () => {
  const state = {
    accounts: [
      { id: 'adm-env', name: 'Fundador', username: 'karuan', googleKey: 'fundador@etnias.site', phone: '(91) 98123-4567' },
      { id: 'adm-role', name: 'Admin Papel', role: 'admin', email: 'adm@etnias.site', phone: '+5511999990000' },
      { id: 'comum-1', name: 'Membro Comum', email: 'membro@etnias.site', phone: '+5511988887777' },
    ],
    guardiao: { gestores: [] },
  };
  const denuncia = { id: 'd1', tipo: 'queimada', descricao: 'Foco de fogo', terraId: '', povoId: '' };
  const rec = resolveAlertRecipients(state, denuncia, {}, { OPY_ADMIN_IDS: 'adm-env' });

  assert.deepEqual(rec.emails.map(x => x.email).sort(), ['adm@etnias.site', 'fundador@etnias.site']);
  assert.deepEqual(rec.whatsapps.map(x => x.phone).sort(), ['+5511999990000', '+5591981234567']);
});
