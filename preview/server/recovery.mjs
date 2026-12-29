// Recuperação de senha e confirmação de contato por código de 6 dígitos (e-mail, WhatsApp ou webhook).
// Unifica o fluxo plugável por webhook (OPY_CODE_WEBHOOK_URL) da base 5750fbc1 com entrega direta via
// Brevo HTTP API (OPY_BREVO_API_KEY + OPY_EMAIL_FROM) e Meta WhatsApp Cloud API (OPY_WHATSAPP_TOKEN + OPY_WHATSAPP_PHONE_ID).
// Sem provedor configurado, nunca simula envio: informa honestamente e mantém a senha provisória pela equipe.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { legacyPhoneToE164, normalizePhone } from './phone.mjs';
import { wahaConfigured, sendWahaText } from './whatsapp.mjs';

export const CODE_MINUTES = 15;
export const MAX_ATTEMPTS = 5;
const OTP_TTL_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
// Um só texto para toda recusa de código.
const CODE_REFUSED = 'Código inválido ou expirado. Confira os 6 dígitos. Depois de 5 erros, peça um código novo.';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function recoveryChannelsStatus(env = process.env) {
  const webhook = !!String(env.OPY_CODE_WEBHOOK_URL || '').trim();
  const brevo = !!(String(env.OPY_BREVO_API_KEY || '').trim() && String(env.OPY_EMAIL_FROM || '').trim());
  const whatsappCloud = !!(String(env.OPY_WHATSAPP_TOKEN || '').trim() && String(env.OPY_WHATSAPP_PHONE_ID || '').trim());
  const whatsappWaha = wahaConfigured(env);
  return { email: brevo || webhook, whatsapp: whatsappCloud || whatsappWaha || webhook, webhook, brevo, whatsappCloud, whatsappWaha };
}

export const providerConfigured = (env = process.env) => {
  const c = recoveryChannelsStatus(env);
  return c.email || c.whatsapp || c.webhook;
};

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
// O contato entra no cálculo: o código vale só para o e-mail ou telefone que o recebeu.
const hashLegacyCode = (code, account, purpose, secret) => createHash('sha256').update(`${secret}|${account.id}|${purpose}|${contactOf(account)?.to || ''}|${code}`).digest();

// Contas importadas do Etnias 1.0 têm contato vindo do sistema antigo; as novas entram na recuperação após confirmar o contato.
export const eligibleForRecovery = account => !!(account.contactVerified || account.emailVerifiedAt || account.phoneVerifiedAt || account.legacyId != null) && !!contactOf(account);

export function contactOf(account) {
  if (account?.googleKey) return { channel: 'email', to: account.googleKey };
  if (account?.phone) return { channel: 'phone', to: account.phone };
  return null;
}

export function issueCode(account, purpose, secret, now = Date.now()) {
  const code = newCode();
  account.codes = { ...(account.codes || {}), [purpose]: { hash: hashLegacyCode(code, account, purpose, secret).toString('hex'), expiresAt: now + CODE_MINUTES * 60e3, attempts: 0, sentAt: now } };
  return code;
}

export function checkCode(account, purpose, code, secret, now = Date.now()) {
  const slot = account.codes?.[purpose];
  if (!slot) return 'none';
  if (now > slot.expiresAt) { delete account.codes[purpose]; return 'expired'; }
  if (slot.attempts >= MAX_ATTEMPTS) return 'locked';
  const ok = /^\d{6}$/.test(String(code || '')) && timingSafeEqual(hashLegacyCode(String(code), account, purpose, secret), Buffer.from(slot.hash, 'hex'));
  if (!ok) { slot.attempts++; return 'wrong'; }
  delete account.codes[purpose];
  return 'ok';
}

// Entrega via webhook (5750fbc1) ou, na falta de webhook, via Brevo / Meta WhatsApp Cloud API.
export async function deliverCode({ channel, to, code, purpose }, env = process.env, doFetch = fetch) {
  const status = recoveryChannelsStatus(env);
  if (status.webhook) {
    const text = purpose === 'recover'
      ? `Seu código para criar uma nova senha no Etnias: ${code}. Vale ${CODE_MINUTES} minutos. Não compartilhe.`
      : `Seu código para confirmar o contato no Etnias: ${code}. Vale ${CODE_MINUTES} minutos.`;
    try {
      const response = await doFetch(env.OPY_CODE_WEBHOOK_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', ...(env.OPY_CODE_WEBHOOK_TOKEN ? { authorization: `Bearer ${env.OPY_CODE_WEBHOOK_TOKEN}` } : {}) },
        body: JSON.stringify({ channel, to, purpose, code, text })
      });
      return response.ok;
    } catch { return false; }
  }
  const directChannel = channel === 'phone' ? 'whatsapp' : channel;
  if ((directChannel === 'email' && status.brevo) || (directChannel === 'whatsapp' && (status.whatsappCloud || status.whatsappWaha))) {
    try {
      const target = directChannel === 'whatsapp' ? (legacyPhoneToE164(to) || to) : to;
      await deliverRecoveryCode({ channel: directChannel, to: target, code, accountName: 'Participante' }, { env, fetchImpl: doFetch });
      return true;
    } catch { return false; }
  }
  return false;
}

// --- Fluxo dedicado de recuperação por e-mail ou WhatsApp (Onda 1 / PERFIL-001 / SEGURANÇA-004) ---
function hashOtp(code, saltHex) {
  return createHmac('sha256', Buffer.from(saltHex, 'hex')).update(`opy-otp-v1:${code}`).digest('hex');
}

function verifyOtp(code, saltHex, expectedHex) {
  const actual = Buffer.from(hashOtp(code, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function normalizeRecoveryTarget(channel, rawTarget, country = 'BR') {
  if (channel === 'email') {
    const email = String(rawTarget || '').trim().toLowerCase();
    if (!email || email.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail(400, 'Informe um endereço de e-mail válido.');
    }
    return email;
  }
  if (channel === 'whatsapp') {
    return normalizePhone(rawTarget, country).e164;
  }
  fail(400, 'Escolha recuperar por e-mail ou WhatsApp.');
}

function samePhoneE164(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const da = String(a).replace(/\D/g, '');
  const db = String(b).replace(/\D/g, '');
  if (!da || !db) return false;
  if (da === db) return true;
  // Tolerância ao 9º dígito brasileiro (+55 + DDD + [9] + 8 dígitos). Só quando os 8 começam por 6 a 9: de 2 a 5 são
  // telefones fixos, e o fixo e o celular com os mesmos 8 dígitos são de pessoas diferentes.
  const stripBr9 = d => /^55\d{2}9[6-9]\d{7}$/.test(d) ? (d.slice(0, 4) + d.slice(5)) : d;
  return da.startsWith('55') && db.startsWith('55') && stripBr9(da) === stripBr9(db);
}

function findAccountByTarget(state, channel, normalizedTarget, expectedAccountId = '') {
  const accounts = state.accounts || [];
  // O número exato vem primeiro; a tolerância ao 9 só vale quando nenhuma conta o tem.
  const exact = channel === 'whatsapp' && accounts.find(acc => (!expectedAccountId || acc.id === expectedAccountId) && legacyPhoneToE164(acc.phone) === normalizedTarget);
  if (exact) return exact;
  return accounts.find(acc => {
    if (expectedAccountId && acc.id !== expectedAccountId) return false;
    if (channel === 'email') return (acc.googleKey || '').toLowerCase() === normalizedTarget;
    if (channel === 'whatsapp') return samePhoneE164(legacyPhoneToE164(acc.phone), normalizedTarget);
    return false;
  }) || null;
}

function isContactEligible(account, channel, env = process.env) {
  if (String(env.OPY_REQUIRE_VERIFIED_RECOVERY || '') === '1') {
    if (account.contactVerified || account.legacyId != null) {
      return channel === 'email' ? !!account.googleKey : !!legacyPhoneToE164(account.phone);
    }
    return channel === 'email' ? !!account.emailVerifiedAt : !!account.phoneVerifiedAt;
  }
  return channel === 'email' ? !!account.googleKey : !!legacyPhoneToE164(account.phone);
}

// Confere só o canal e o formato do contato.
export function recoveryTarget({ channel, target, country = 'BR', env = process.env }) {
  if (!recoveryChannelsStatus(env)[channel]) {
    const label = channel === 'email' ? 'e-mail (Brevo)' : 'WhatsApp';
    fail(503, `O envio automático por ${label} ainda não está configurado neste servidor. Solicite uma senha provisória à equipe do Etnias.`);
  }
  return normalizeRecoveryTarget(channel, target, country);
}

export function issueRecoveryCode(state, { channel, target, country = 'BR', accountId = '', env = process.env, now = Date.now() }) {
  const normalized = recoveryTarget({ channel, target, country, env });
  const account = findAccountByTarget(state, channel, normalized, accountId);
  const eligible = !!account && isContactEligible(account, channel, env);
  // A espera confere-se antes de alterar o estado: um erro depois de uma alteração faz recarregar o banco inteiro.
  const existing = eligible ? state.recoveryCodes?.[account.id] : null;
  if (existing && now - existing.createdAt < COOLDOWN_MS) {
    fail(429, 'Aguarde 1 minuto antes de solicitar outro código.');
  }
  state.recoveryCodes ||= {};
  for (const [id, entry] of Object.entries(state.recoveryCodes)) {
    if (!entry || entry.expiresAt <= now) delete state.recoveryCodes[id];
  }
  if (!eligible) return { normalized, deliver: null };
  const code = newCode();
  const salt = randomBytes(16).toString('hex');
  state.recoveryCodes[account.id] = {
    channel,
    target: normalized,
    salt,
    hash: hashOtp(code, salt),
    createdAt: now,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    used: false
  };
  return {
    normalized,
    deliver: { channel, to: normalized, code, accountName: account.name || 'Participante' }
  };
}

export function verifyAndConsumeRecoveryCode(state, { channel, target, country = 'BR', code, accountId = '', now = Date.now() }) {
  const normalized = normalizeRecoveryTarget(channel, target, country);
  const cleanCode = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) fail(400, 'Informe o código numérico de 6 dígitos.');
  const account = findAccountByTarget(state, channel, normalized, accountId);
  const entry = account ? state.recoveryCodes?.[account.id] : null;
  // O código travado fica guardado até vencer, e com ele a espera de 1 minuto para pedir outro.
  const targetMatch = !!entry && (channel === 'whatsapp' ? samePhoneE164(entry.target, normalized) : entry.target === normalized);
  const open = !!entry && !entry.used && entry.channel === channel && targetMatch && entry.expiresAt > now && entry.attempts < MAX_ATTEMPTS;
  if (!open) fail(400, CODE_REFUSED);
  if (!verifyOtp(cleanCode, entry.salt, entry.hash)) {
    entry.attempts += 1;
    fail(400, CODE_REFUSED);
  }
  entry.used = true;
  delete state.recoveryCodes[account.id];
  return account;
}

// Registro de segurança da conta (Configurações). Está aqui, e não em account.mjs, para admin.mjs o usar sem fechar um ciclo de imports.
export function recordSecurityEvent(account, event, detail = '', now = Date.now()) {
  account.securityLog ||= [];
  account.securityLog.push({ event, detail: String(detail || '').slice(0, 120), at: now });
  if (account.securityLog.length > 30) account.securityLog = account.securityLog.slice(-30);
}

// Toda recuperação de conta deixa como acesso só o contato usado e a senha nova. `channel` é o canal do código; sem ele
// (senha provisória da equipe) os contatos ficam. Regista e devolve o que saiu, para a pessoa saber o que cadastrar de novo.
export function revokeAccess(state, account, { channel = '', keepTwoFactor = false, now = Date.now() } = {}) {
  const removed = [];
  if (channel === 'email') {
    if (account.phone) removed.push('telefone');
    account.phone = ''; delete account.phoneVerifiedAt;
  } else if (channel) {
    if (account.googleKey) removed.push('e-mail');
    account.googleKey = ''; delete account.emailVerifiedAt;
  }
  if (account.totp && !keepTwoFactor) { removed.push('duas etapas'); delete account.totp; }
  if (state.pushSubscriptions?.[account.id]?.length) removed.push('avisos no aparelho');
  if (state.pushSubscriptions) delete state.pushSubscriptions[account.id];
  if (account.googleSub) removed.push('entrada com Google');
  delete account.googleSub;
  // Pedidos a meio: códigos por usar e duas etapas por ativar.
  delete account.codes; delete account.totpPending;
  if (state.recoveryCodes) delete state.recoveryCodes[account.id];
  account.sessions = [];
  const how = channel ? `Redefinição concluída via ${channel === 'email' ? 'e-mail' : 'WhatsApp'}` : 'Senha provisória emitida pela equipe';
  recordSecurityEvent(account, channel ? 'senha_recuperada' : 'senha_provisoria', removed.length ? `${how}. Retirado da conta: ${removed.join(', ')}` : how, now);
  return removed;
}

export async function deliverRecoveryCode({ channel, to, code, accountName }, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  if (channel === 'email' && status.brevo) {
    const apiKey = String(env.OPY_BREVO_API_KEY || '').trim();
    const fromEmail = String(env.OPY_EMAIL_FROM || '').trim();
    const fromName = String(env.OPY_EMAIL_FROM_NAME || 'Etnias').trim();
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: to, name: accountName }],
        subject: 'Seu código de recuperação de senha — Etnias',
        textContent: `Olá, ${accountName}.\n\nUse este código temporário para redefinir sua senha no Etnias: ${code}\n\nO código vale por 10 minutos e funciona uma única vez. Nunca compartilhe este código.\nSe você não pediu esta recuperação, ignore esta mensagem.`
      })
    });
    if (!res.ok) fail(502, 'Não foi possível enviar o e-mail de recuperação agora. Tente novamente em instantes.');
    return { delivered: true };
  }
  if (channel === 'whatsapp' && status.whatsappCloud) {
    const token = String(env.OPY_WHATSAPP_TOKEN || '').trim();
    const phoneId = String(env.OPY_WHATSAPP_PHONE_ID || '').trim();
    const template = String(env.OPY_WHATSAPP_AUTH_TEMPLATE || '').trim();
    const lang = String(env.OPY_WHATSAPP_AUTH_LANG || 'pt_BR').trim();
    const digits = to.replace(/\D/g, '');
    const payload = template
      ? {
          messaging_product: 'whatsapp',
          to: digits,
          type: 'template',
          template: {
            name: template,
            language: { code: lang },
            components: [
              { type: 'body', parameters: [{ type: 'text', text: code }] },
              { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] }
            ]
          }
        }
      : {
          messaging_product: 'whatsapp',
          to: digits,
          type: 'text',
          text: { body: `Etnias: seu código temporário de recuperação é ${code}. Vale por 10 minutos e funciona uma única vez.` }
        };
    try {
      const res = await fetchImpl(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) return { delivered: true };
      const errText = await res.text().catch(() => '');
      console.error('[recovery] WhatsApp Cloud API failed:', res.status, errText.slice(0, 200));
    } catch (err) {
      console.error('[recovery] WhatsApp Cloud API error:', err?.message || err);
    }
    if (!status.whatsappWaha) {
      fail(502, 'Não foi possível enviar o código pelo WhatsApp agora. Tente novamente em instantes.');
    }
  }
  if (channel === 'whatsapp' && status.whatsappWaha) {
    const body = `Etnias: seu código temporário de recuperação é *${code}*. Vale por 10 minutos e funciona uma única vez. Não compartilhe com ninguém.`;
    try {
      await sendWahaText(to, body, env, fetchImpl);
      return { delivered: true };
    } catch (err) {
      console.error('[recovery] WAHA send failed:', err?.message || err);
      fail(502, 'Não foi possível enviar o código pelo WhatsApp agora. Verifique se o WhatsApp oficial do Etnias está conectado.');
    }
  }
  if (status.webhook) {
    const ok = await deliverCode({ channel: channel === 'whatsapp' ? 'phone' : channel, to, code, purpose: 'recover' }, env, fetchImpl);
    if (!ok) fail(502, 'Não foi possível enviar o código de recuperação agora. Tente novamente em instantes.');
    return { delivered: true };
  }
  fail(503, 'O envio automático ainda não está configurado neste servidor.');
}

export async function notifyPasswordChanged(account, channel, { env = process.env, fetchImpl = fetch } = {}) {
  const status = recoveryChannelsStatus(env);
  try {
    if (channel === 'email' && status.brevo && account.googleKey) {
      await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'api-key': String(env.OPY_BREVO_API_KEY).trim(), 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { name: String(env.OPY_EMAIL_FROM_NAME || 'Etnias').trim(), email: String(env.OPY_EMAIL_FROM).trim() },
          to: [{ email: account.googleKey, name: account.name || 'Participante' }],
          subject: 'Sua senha no Etnias foi alterada',
          textContent: `Olá, ${account.name || 'Participante'}.\n\nConfirmamos que a senha da sua conta no Etnias foi redefinida com sucesso. Se você não reconhece esta alteração, entre em contato imediatamente com a equipe do Etnias.`
        })
      });
    }
  } catch {
    // Falha na notificação secundária não desfaz a troca já confirmada.
  }
}
