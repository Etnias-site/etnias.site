import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAlertEmail,
  normalizeAlertWhatsapp,
  resolveAlertRecipients,
  dispatchGuardiaoDenunciaAlerts,
} from '../../preview/server/guardiao-alerts.mjs';

test('Guardião Alertas: valida e-mail e WhatsApp de alerta', () => {
  assert.equal(normalizeAlertEmail(' Operador@Etnias.Site '), 'operador@etnias.site');
  assert.equal(normalizeAlertWhatsapp('(91) 98888-7777'), '+5591988887777');
  assert.throws(() => normalizeAlertEmail('invalido'), err => err.status === 400);
  assert.throws(() => normalizeAlertWhatsapp('123'), err => err.status === 400);
});

test('Guardião Alertas: seleciona apenas operadores/lideranças do território atingido + admin geral', () => {
  const state = {
    accounts: [
      { id: 'u-adm', name: 'Admin Geral', googleKey: 'admin@etnias.site', phone: '+5511999990000' },
      { id: 'u-turi', name: 'Operador Turiwara', googleKey: 'conta@etnias.site' },
      { id: 'u-outro', name: 'Operador Outro Povo', googleKey: 'outro@etnias.site', phone: '+5592988881111' },
    ],
    guardiao: {
      gestores: [
        { id: 'g1', userId: 'u-adm', nomeCompleto: 'Admin Geral', funcao: 'admin_geral', funcoes: ['admin_geral'], status: 'ativo', alertEmail: 'alerta-adm@etnias.site', alertWhatsapp: '+5511999990000', notificarEmail: true, notificarWhatsapp: true },
        { id: 'g2', userId: 'u-turi', nomeCompleto: 'Operador Turiwara', funcao: 'moderador_territorial', funcoes: ['moderador_territorial'], povoId: 'povo-turi', territoriosIds: ['terra-1'], status: 'ativo', alertEmail: 'turiwara@aldeia.org', alertWhatsapp: '+5591981234567', notificarEmail: true, notificarWhatsapp: true },
        { id: 'g3', userId: 'u-outro', nomeCompleto: 'Operador Outro Povo', funcao: 'lideranca', funcoes: ['lideranca'], povoId: 'povo-outro', territoriosIds: ['terra-2'], status: 'ativo', alertEmail: 'outro@aldeia.org', alertWhatsapp: '+5592988881111', notificarEmail: true, notificarWhatsapp: true },
      ],
    },
  };

  const denuncia = {
    id: 'den-1',
    tipo: 'desmatamento',
    tipoLabel: 'Desmatamento',
    descricao: 'Abertura ilegal de ramal na borda norte da terra.',
    anonimo: true,
    authorId: 'u-denunciante',
    terraId: 'terra-1',
    terraNome: 'TI Turiwara',
    povoId: 'povo-turi',
  };

  const rec = resolveAlertRecipients(state, denuncia, { terraId: 'terra-1', terraNome: 'TI Turiwara', povoId: 'povo-turi' });
  const emails = rec.emails.map(x => x.email).sort();
  const phones = rec.whatsapps.map(x => x.phone).sort();

  assert.deepEqual(emails, ['alerta-adm@etnias.site', 'turiwara@aldeia.org']);
  assert.deepEqual(phones, ['+5511999990000', '+5591981234567']);
});

test('Guardião Alertas: dispara e-mail (Brevo) e WhatsApp (Meta Cloud + fallback WAHA) preservando anonimato', async () => {
  const state = {
    accounts: [],
    guardiao: {
      gestores: [
        { id: 'g1', userId: 'u-op', nomeCompleto: 'Karuã Operador', funcao: 'moderador', povoId: 'p1', territoriosIds: ['t1'], status: 'ativo', alertEmail: 'karua@etnias.site', alertWhatsapp: '+5591981234567', notificarEmail: true, notificarWhatsapp: true },
      ],
    },
  };
  const env = {
    OPY_BREVO_API_KEY: 'brevo-key',
    OPY_EMAIL_FROM: 'alertas@etnias.site',
    OPY_WHATSAPP_TOKEN: 'meta-tok',
    OPY_WHATSAPP_PHONE_ID: '998877',
    OPY_WHATSAPP_WAHA_URL: 'http://waha:3000',
  };
  const calls = [];
  const fakeFetch = async (url, opts) => {
    const u = String(url);
    calls.push({ url: u, body: opts?.body ? JSON.parse(opts.body) : null });
    if (u.includes('graph.facebook.com')) {
      return { ok: false, status: 500, text: async () => 'temp fail' };
    }
    if (u.includes('/api/contacts/check-exists')) {
      return { ok: true, json: async () => ({ numberExists: true, chatId: '5591981234567@c.us' }) };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };

  const result = await dispatchGuardiaoDenunciaAlerts({
    state,
    denuncia: {
      id: 'den-2',
      tipo: 'queimada',
      tipoLabel: 'Queimada',
      descricao: 'Foco de incêndio próximo ao igarapé.',
      anonimo: true,
      authorId: 'u-anon',
      terraId: 't1',
      terraNome: 'TI Alto Rio',
      povoId: 'p1',
    },
    routing: { terraId: 't1', terraNome: 'TI Alto Rio', povoId: 'p1' },
    env,
    fetchImpl: fakeFetch,
  });

  assert.equal(result.emailEnviados, 1);
  assert.equal(result.whatsappEnviados, 1);
  assert.equal(result.erros.length, 0);
  assert.ok(calls.some(c => c.url.includes('api.brevo.com/v3/smtp/email')));
  assert.ok(calls.some(c => c.url.includes('graph.facebook.com')));
  assert.ok(calls.some(c => c.url.includes('/api/sendText')));
});
