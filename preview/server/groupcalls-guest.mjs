// Sala de reunião para convidados externos (sem conta no Etnias):
// Rota pública /reuniao/<callId>?t=<inviteToken> + API isolada /api/reuniao.
// Só libera acesso enquanto a chamada em grupo estiver ativa e o inviteToken bater exatamente;
// zero acesso ao resto do Etnias e expiração automática assim que a chamada termina.
import { randomUUID } from 'node:crypto';
import { readState, transact } from './store.mjs';
import { iceServers } from './calls.mjs';
import { settleGroupCalls, GCALL_MAX } from './groupcalls.mjs';

const STALE_MS = 25000;
const REOPEN_GRACE_MS = 10 * 60 * 1000;
const SDP_MAX = 20000;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
const GUEST_RE = /^[a-f0-9-]{8,64}$/i;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
const present = (c, now) => Object.entries(c.members || {}).filter(([, m]) => now - m.seen < STALE_MS);

function findActiveCall(state, callId, inviteToken, now, allowReopen = false) {
  settleGroupCalls(state, now);
  if (!UUID_RE.test(String(callId || ''))) fail(404, 'Reunião não encontrada ou já encerrada.');
  const tok = String(inviteToken || '').trim();
  if (!TOKEN_RE.test(tok)) fail(403, 'Link de convite inválido.');
  const c = (state.groupCalls || []).find(x => x.id === callId);
  if (!c) fail(404, 'Esta reunião já terminou.');
  if (!c.inviteToken || c.inviteToken !== tok) fail(403, 'Link de convite inválido ou expirado.');
  if (c.endedAt) {
    // Se a sala fechou há pouco (ex.: anfitrião alternou para o WhatsApp no celular para mandar o link), reabre automaticamente.
    if (allowReopen && (now - c.endedAt) < REOPEN_GRACE_MS) {
      c.endedAt = 0;
    } else {
      fail(404, 'Esta reunião já terminou.');
    }
  }
  return c;
}

export function guestCallAction(state, body, now = Date.now()) {
  const action = String(body.action || '');
  const c = findActiveCall(state, body.callId, body.inviteToken, now, action === 'guest_join');

  if (action === 'guest_join') {
    const rawName = String(body.guestName || '').replace(/\s+/g, ' ').trim().slice(0, 48);
    if (rawName.length < 2) fail(400, 'Informe seu nome para entrar na reunião.');
    const guestId = GUEST_RE.test(String(body.guestId || '')) ? String(body.guestId) : randomUUID();
    const gKey = `ext:${guestId}`;
    if (!c.members[gKey] && Object.keys(c.members).length >= GCALL_MAX) {
      fail(409, `A reunião já atingiu o limite de ${GCALL_MAX} participantes.`);
    }
    const label = rawName.endsWith('(convidado)') ? rawName : `${rawName} (convidado)`;
    c.members[gKey] = { name: label, seen: now, joinedAt: c.members[gKey]?.joinedAt || now, external: true };
    c.signals = (c.signals || []).filter(s => s.to !== gKey && s.from !== gKey);
    return {
      ok: true,
      guestId,
      guestKey: gKey,
      room: {
        id: c.id,
        groupName: c.groupName,
        kind: c.kind,
        members: present(c, now).map(([key, m]) => ({ key, name: m.name, joinedAt: m.joinedAt })),
      },
    };
  }

  const guestId = String(body.guestId || '').trim();
  if (!GUEST_RE.test(guestId)) fail(400, 'Sessão de convidado inválida.');
  const gKey = `ext:${guestId}`;
  if (!c.members[gKey]) fail(409, 'Entre na reunião antes.');

  if (action === 'guest_beat') {
    c.members[gKey].seen = now;
    return { ok: true, callId: c.id };
  }

  if (action === 'guest_leave') {
    delete c.members[gKey];
    c.signals = (c.signals || []).filter(s => s.to !== gKey && s.from !== gKey);
    if (!Object.keys(c.members).length) { c.endedAt = now; c.signals = []; }
    return { ok: true, callId: c.id };
  }

  if (action === 'guest_signal') {
    if (typeof body.to !== 'string' || !Object.hasOwn(c.members, body.to) || body.to === gKey) {
      fail(404, 'Esta pessoa saiu da reunião.');
    }
    if (!['offer', 'answer'].includes(body.type) || typeof body.sdp !== 'string' || !body.sdp.startsWith('v=0') || body.sdp.length > SDP_MAX) {
      fail(400, 'Sinal WebRTC inválido.');
    }
    c.members[gKey].seen = now;
    c.signals = (c.signals || []).filter(s => !(s.from === gKey && s.to === body.to && s.type === body.type));
    const sig = { seq: ++c.seq, from: gKey, to: body.to, type: body.type, sdp: body.sdp, at: now };
    c.signals.push(sig);
    return { ok: true, callId: c.id, seq: sig.seq };
  }

  fail(400, 'Ação de reunião inválida.');
}

export function guestCallView(state, params = new URLSearchParams(), env = process.env, now = Date.now(), allowReopen = false) {
  const callId = String(params.get('callId') || '').trim();
  const inviteToken = String(params.get('t') || params.get('inviteToken') || '').trim();
  const guestId = String(params.get('guestId') || '').trim();
  const since = Number(params.get('since')) || 0;
  const c = findActiveCall(state, callId, inviteToken, now, allowReopen);
  const gKey = GUEST_RE.test(guestId) ? `ext:${guestId}` : '';
  const joined = !!gKey && !!c.members[gKey] && (now - c.members[gKey].seen < STALE_MS);
  const fakeMe = { id: guestId || 'guest' };
  return {
    ok: true,
    me: gKey,
    joined,
    max: GCALL_MAX,
    iceServers: iceServers(fakeMe, env, now),
    room: {
      id: c.id,
      groupName: c.groupName,
      kind: c.kind,
      members: present(c, now).map(([key, m]) => ({ key, name: m.name, joinedAt: m.joinedAt })),
      ...(joined ? { signals: (c.signals || []).filter(s => s.to === gKey && s.seq > since).map(({ seq, from, type, sdp }) => ({ seq, from, type, sdp })) } : {}),
    },
  };
}

function renderGuestPage({ callId, inviteToken, room, error }) {
  const title = room ? `${room.groupName} · Reunião Etnias` : 'Reunião encerrada · Etnias';
  if (error || !room) {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><link rel="stylesheet" href="/assets/reuniao.css?v=20261228v1"></head><body><main><div class="card"><h1>📞 Reunião indisponível</h1><p>${esc(error || 'Esta reunião já terminou ou o link expirou.')}</p><a href="/">Ir para o Etnias.site</a></div></main></body></html>`;
  }
  const kindLabel = room.kind === 'audio' ? 'Reunião de voz' : 'Reunião de vídeo';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><link rel="stylesheet" href="/assets/reuniao.css?v=20261228v1"><script src="/assets/reuniao.js?v=20261228v1" defer></script></head><body data-call-id="${esc(callId)}" data-token="${esc(inviteToken)}" data-kind="${esc(room.kind || 'video')}">
<header><div><strong>🌿 ${esc(room.groupName)}</strong><br><small>${esc(kindLabel)} · Convite externo Etnias.site</small></div><small id="count">${room.members.length} na sala</small></header>
<main>
  <form class="join-card" id="join-form">
    <h1>Entrar na reunião</h1>
    <p>Você foi convidado para participar desta reunião sem precisar criar conta no Etnias. O link expira automaticamente ao término.</p>
    <input id="guest-name" type="text" required minlength="2" maxlength="48" placeholder="Digite seu nome…" autocomplete="name">
    <button class="btn" id="join-btn" type="submit">📞 Entrar na reunião</button>
    <div class="err" id="join-err" role="alert"></div>
  </form>
  <section class="stage" id="stage" aria-label="Sala da reunião">
    <div class="status" id="status">Conectando…</div>
    <div class="grid" id="grid"></div>
    <div class="bar">
      <button type="button" class="btn is-sec" id="btn-mic">🎤 Microfone</button>
      <button type="button" class="btn is-sec" id="btn-cam"${room.kind === 'audio' ? ' hidden' : ''}>📷 Câmera</button>
      <button type="button" class="btn is-sec" id="btn-screen"${room.kind === 'audio' ? ' hidden' : ''}>🖥️ Tela</button>
      <button type="button" class="btn is-danger" id="btn-leave">📞 Sair</button>
    </div>
  </section>
</main></body></html>`;
}

export default async function guestCallHandler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (pathname === '/api/reuniao') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      if (req.method === 'GET') {
        const { data: state } = await readState();
        const view = guestCallView(state, url.searchParams, process.env);
        res.statusCode = 200;
        return res.end(JSON.stringify(view));
      }
      if (req.method === 'POST') {
        const parts = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 64 * 1024) { res.statusCode = 413; return res.end(JSON.stringify({ error: 'Corpo muito grande.' })); }
          parts.push(chunk);
        }
        let body = {};
        try { body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); }
        catch { res.statusCode = 400; return res.end(JSON.stringify({ error: 'JSON inválido.' })); }
        let out = null;
        await transact(state => { out = guestCallAction(state, body); });
        res.statusCode = 200;
        return res.end(JSON.stringify(out));
      }
      res.statusCode = 405;
      return res.end(JSON.stringify({ error: 'Método não permitido.' }));
    } catch (err) {
      res.statusCode = err?.status || 500;
      return res.end(JSON.stringify({ error: err?.message || 'Erro na reunião.' }));
    }
  }

  const m = pathname.match(/^\/reuniao\/([^/]+)$/);
  if (m && (req.method === 'GET' || req.method === 'HEAD')) {
    const callId = decodeURIComponent(m[1]);
    const inviteToken = String(url.searchParams.get('t') || url.searchParams.get('invite') || '').trim();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    try {
      const { data: state } = await readState();
      const view = guestCallView(state, new URLSearchParams({ callId, t: inviteToken }), process.env, Date.now(), true);
      res.statusCode = 200;
      return res.end(req.method === 'HEAD' ? undefined : renderGuestPage({ callId, inviteToken, room: view.room }));
    } catch (err) {
      res.statusCode = err?.status || 404;
      return res.end(req.method === 'HEAD' ? undefined : renderGuestPage({ callId, inviteToken, room: null, error: err?.message }));
    }
  }

  res.statusCode = 404;
  res.end('Not found');
}
