// Alertas externos do Guardião da Floresta por E-mail (Brevo) e WhatsApp (Meta Cloud API + fallback WAHA).
// Notifica administradores, lideranças e operadores territoriais quando surge uma denúncia na sua região.
import { legacyPhoneToE164 } from './phone.mjs';
import { recoveryChannelsStatus } from './recovery.mjs';
import { sendWahaText, sendWahaFile } from './whatsapp.mjs';
import { isEnvAdmin } from './rbac.mjs';

function cleanStr(v, max = 200) {
  return String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function normalizeAlertEmail(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) {
    throw Object.assign(new Error('Informe um e-mail válido para receber alertas do Guardião.'), { status: 400 });
  }
  return s;
}

export function normalizeAlertWhatsapp(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const e164 = legacyPhoneToE164(s);
  if (!e164) {
    throw Object.assign(new Error('Informe um WhatsApp válido com DDD (ex.: (91) 98888-7777).'), { status: 400 });
  }
  return e164;
}

function isGeneralRole(gestor) {
  const fn = String(gestor?.funcao || '');
  const fns = Array.isArray(gestor?.funcoes) ? gestor.funcoes : [];
  return fn === 'admin_geral' || fns.includes('admin_geral');
}

function matchesTerritory(gestor, denuncia, routing) {
  if (isGeneralRole(gestor)) return true;

  const status = routing?.roteamentoStatus || denuncia?.roteamentoStatus || '';
  if (status && status !== 'encaminhada_povo') return false;

  const terraId = routing?.terraId || denuncia?.terraId || '';
  const povoId = routing?.povoId || denuncia?.povoId || '';
  const orgId = denuncia?.organizacaoId || '';
  const gestorTerras = Array.isArray(gestor.territoriosIds) ? gestor.territoriosIds.filter(Boolean) : [];

  // Sem território e sem organização identificados, apenas Admin Geral recebe o alerta.
  if (!terraId && !orgId) return false;

  if (orgId && gestor.organizacaoId && gestor.organizacaoId === orgId) {
    if (gestorTerras.length > 0) {
      return !!terraId && gestorTerras.includes(terraId);
    }
    return true;
  }

  if (terraId && gestorTerras.length > 0) {
    return gestorTerras.includes(terraId);
  }

  if (terraId && povoId && gestor.povoId && gestor.povoId === povoId && gestorTerras.length === 0) {
    return true;
  }

  return false;
}

export function resolveAlertRecipients(state, denuncia, routing = {}, env = process.env) {
  const g = state?.guardiao || {};
  const gestores = Array.isArray(g.gestores) ? g.gestores : [];
  const accounts = Array.isArray(state?.accounts) ? state.accounts : [];
  const accById = new Map(accounts.map(a => [a.id, a]));
  const gestorByUserId = new Map(gestores.filter(m => m && m.userId).map(m => [m.userId, m]));

  const emails = new Map();
  const whatsapps = new Map();

  for (const m of gestores) {
    if (!m || m.status !== 'ativo') continue;
    if (denuncia?.authorId && m.userId === denuncia.authorId && !isGeneralRole(m)) continue;
    if (!matchesTerritory(m, denuncia, routing)) continue;

    const acc = accById.get(m.userId);
    const nome = cleanStr(m.nomeCompleto || acc?.name || 'Guardião', 80);

    if (m.notificarEmail !== false) {
      const em = cleanStr(m.alertEmail || acc?.googleKey || acc?.email || '', 120).toLowerCase();
      if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) && !emails.has(em)) {
        emails.set(em, { email: em, name: nome, gestorId: m.id, userId: m.userId });
      }
    }
    if (m.notificarWhatsapp !== false) {
      const ph = legacyPhoneToE164(m.alertWhatsapp || acc?.phone || '');
      if (ph && !whatsapps.has(ph)) {
        whatsapps.set(ph, { phone: ph, name: nome, gestorId: m.id, userId: m.userId });
      }
    }
  }

  // Inclui automaticamente administradores gerais da plataforma mesmo que não estejam em state.guardiao.gestores.
  for (const acc of accounts) {
    if (!acc || !acc.id) continue;
    if (!(isEnvAdmin(acc, env) || acc.role === 'admin')) continue;
    const gm = gestorByUserId.get(acc.id);
    if (gm && gm.status && gm.status !== 'ativo') continue;
    const nome = cleanStr(gm?.nomeCompleto || acc.name || 'Administrador', 80);
    if (!gm || gm.notificarEmail !== false) {
      const em = cleanStr(gm?.alertEmail || acc.googleKey || acc.email || '', 120).toLowerCase();
      if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) && !emails.has(em)) {
        emails.set(em, { email: em, name: nome, gestorId: gm?.id || '', userId: acc.id });
      }
    }
    if (!gm || gm.notificarWhatsapp !== false) {
      const ph = legacyPhoneToE164(gm?.alertWhatsapp || acc.phone || '');
      if (ph && !whatsapps.has(ph)) {
        whatsapps.set(ph, { phone: ph, name: nome, gestorId: gm?.id || '', userId: acc.id });
      }
    }
  }

  return {
    emails: [...emails.values()],
    whatsapps: [...whatsapps.values()],
  };
}

export function buildDenunciaAlertMessage(denuncia, routing = {}, baseUrl = 'https://etnias.site') {
  const tipo = cleanStr(denuncia?.tipoLabel || denuncia?.tipo || 'Ocorrência ambiental', 60);
  const local = cleanStr(routing?.terraNome || denuncia?.terraNome || denuncia?.comunidade || routing?.povoNome || 'Território monitorado', 120);
  const data = cleanStr(denuncia?.data_ocorrencia || '', 20) || new Date().toISOString().slice(0, 10);
  const resumo = cleanStr(denuncia?.descricao || '', 240);
  const link = `${String(baseUrl || 'https://etnias.site').replace(/\/+$/, '')}/admin/#guardiao`;
  const subject = `[Guardião da Floresta] Nova denúncia: ${tipo} — ${local}`;
  const text = [
    `🚨 ALERTA TERRITORIAL — GUARDIÃO DA FLORESTA (Etnias.site)`,
    `Tipo: ${tipo}`,
    `Território / Região: ${local}`,
    `Data registrada: ${data}`,
    resumo ? `Resumo: ${resumo}` : '',
    `Acesse o painel para curadoria: ${link}`,
    `Obs.: Identidade de relatos anônimos permanece protegida.`
  ].filter(Boolean).join('\n');
  return { subject, text, link };
}

export async function sendGuardiaoEmail({ toEmail, toName, subject, text }, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  if (status.brevo) {
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'api-key': String(env.OPY_BREVO_API_KEY || '').trim(),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: String(env.OPY_EMAIL_FROM_NAME || 'Guardião da Floresta · Etnias').trim(),
          email: String(env.OPY_EMAIL_FROM || '').trim(),
        },
        to: [{ email: toEmail, name: toName || 'Guardião' }],
        subject,
        textContent: text,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Brevo HTTP ${res.status}: ${errText.slice(0, 140)}`);
    }
    return { provider: 'brevo', ok: true };
  }
  if (status.webhook) {
    const res = await fetchImpl(env.OPY_CODE_WEBHOOK_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'content-type': 'application/json',
        ...(env.OPY_CODE_WEBHOOK_TOKEN ? { authorization: `Bearer ${env.OPY_CODE_WEBHOOK_TOKEN}` } : {}),
      },
      body: JSON.stringify({ channel: 'email', to: toEmail, purpose: 'guardiao_alert', subject, text }),
    });
    if (!res.ok) throw new Error(`Webhook HTTP ${res.status}`);
    return { provider: 'webhook', ok: true };
  }
  return { provider: 'none', ok: false, skipped: true };
}

export async function sendGuardiaoWhatsApp({ toPhone, text }, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  if (status.whatsappCloud) {
    const token = String(env.OPY_WHATSAPP_TOKEN || '').trim();
    const phoneId = String(env.OPY_WHATSAPP_PHONE_ID || '').trim();
    const digits = String(toPhone || '').replace(/\D/g, '');
    try {
      const res = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: digits,
          type: 'text',
          text: { body: text },
        }),
      });
      if (res.ok) return { provider: 'whatsapp_cloud', ok: true };
      const errText = await res.text().catch(() => '');
      console.error('[guardiao-alerts] WhatsApp Cloud API failed:', res.status, errText.slice(0, 160));
    } catch (err) {
      console.error('[guardiao-alerts] WhatsApp Cloud API error:', err?.message || err);
    }
    if (!status.whatsappWaha) throw new Error('Falha ao enviar alerta pela Meta WhatsApp Cloud API.');
  }
  if (status.whatsappWaha) {
    await sendWahaText(toPhone, text, env, fetchImpl);
    return { provider: 'waha', ok: true };
  }
  if (status.webhook) {
    const res = await fetchImpl(env.OPY_CODE_WEBHOOK_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'content-type': 'application/json',
        ...(env.OPY_CODE_WEBHOOK_TOKEN ? { authorization: `Bearer ${env.OPY_CODE_WEBHOOK_TOKEN}` } : {}),
      },
      body: JSON.stringify({ channel: 'phone', to: toPhone, purpose: 'guardiao_alert', text }),
    });
    if (!res.ok) throw new Error(`Webhook HTTP ${res.status}`);
    return { provider: 'webhook', ok: true };
  }
  return { provider: 'none', ok: false, skipped: true };
}

export async function sendGuardiaoWhatsAppFile({ toPhone, filename, mimetype = 'application/pdf', url = '', dataBase64 = '', caption = '' }, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  if (status.whatsappCloud && url) {
    const token = String(env.OPY_WHATSAPP_TOKEN || '').trim();
    const phoneId = String(env.OPY_WHATSAPP_PHONE_ID || '').trim();
    const digits = String(toPhone || '').replace(/\D/g, '');
    try {
      const res = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: digits,
          type: 'document',
          document: { link: url, filename: filename || 'documento.pdf', caption: caption || '' },
        }),
      });
      if (res.ok) return { provider: 'whatsapp_cloud', ok: true };
      const errText = await res.text().catch(() => '');
      console.error('[guardiao-alerts] WhatsApp Cloud document failed:', res.status, errText.slice(0, 160));
    } catch (err) {
      console.error('[guardiao-alerts] WhatsApp Cloud document error:', err?.message || err);
    }
    if (!status.whatsappWaha) throw new Error('Falha ao enviar documento pela Meta WhatsApp Cloud API.');
  }
  if (status.whatsappWaha) {
    await sendWahaFile(toPhone, { filename, mimetype, data: dataBase64, url, caption }, env, fetchImpl);
    return { provider: 'waha', ok: true };
  }
  return { provider: 'none', ok: false, skipped: true };
}

export async function dispatchGuardiaoDenunciaAlerts({ state, denuncia, routing = {}, env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  const recipients = resolveAlertRecipients(state, denuncia, routing, env);
  const msg = buildDenunciaAlertMessage(denuncia, routing, env.OPY_PUBLIC_URL || 'https://etnias.site');

  let emailEnviados = 0;
  let whatsappEnviados = 0;
  const erros = [];

  const tasks = [];
  if (status.email) {
    for (const r of recipients.emails) {
      tasks.push(
        sendGuardiaoEmail({ toEmail: r.email, toName: r.name, subject: msg.subject, text: msg.text }, { env, fetchImpl })
          .then(res => { if (res.ok) emailEnviados++; })
          .catch(err => { erros.push(`email:${r.email}:${err?.message || err}`); })
      );
    }
  }
  if (status.whatsapp) {
    for (const r of recipients.whatsapps) {
      tasks.push(
        sendGuardiaoWhatsApp({ toPhone: r.phone, text: msg.text }, { env, fetchImpl })
          .then(res => { if (res.ok) whatsappEnviados++; })
          .catch(err => { erros.push(`whatsapp:${r.phone}:${err?.message || err}`); })
      );
    }
  }

  if (tasks.length) await Promise.allSettled(tasks);
  return {
    totalEmailsAlvo: recipients.emails.length,
    totalWhatsappsAlvo: recipients.whatsapps.length,
    emailEnviados,
    whatsappEnviados,
    canaisAtivos: { email: status.email, whatsapp: status.whatsapp },
    erros,
  };
}
