// Sala de reunião para convidados externos (sem conta no Etnias):
// Rota pública /reuniao/<callId>?t=<inviteToken> + API isolada /api/reuniao.
// Só libera acesso enquanto a chamada em grupo estiver ativa e o inviteToken bater exatamente;
// zero acesso ao resto do Etnias e expiração automática assim que a chamada termina.
import { randomUUID } from 'node:crypto';
import { readState, transact } from './store.mjs';
import { iceServers } from './calls.mjs';
import { settleGroupCalls, GCALL_MAX } from './groupcalls.mjs';

const STALE_MS = 25000;
const SDP_MAX = 20000;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{8,64}$/;
const GUEST_RE = /^[a-f0-9-]{8,64}$/i;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
const present = (c, now) => Object.entries(c.members || {}).filter(([, m]) => now - m.seen < STALE_MS);

function findActiveCall(state, callId, inviteToken, now) {
  settleGroupCalls(state, now);
  if (!UUID_RE.test(String(callId || ''))) fail(404, 'Reunião não encontrada ou já encerrada.');
  const tok = String(inviteToken || '').trim();
  if (!TOKEN_RE.test(tok)) fail(403, 'Link de convite inválido.');
  const c = (state.groupCalls || []).find(x => x.id === callId && !x.endedAt);
  if (!c) fail(404, 'Esta reunião já terminou.');
  if (!c.inviteToken || c.inviteToken !== tok) fail(403, 'Link de convite inválido ou expirado.');
  return c;
}

export function guestCallAction(state, body, now = Date.now()) {
  const c = findActiveCall(state, body.callId, body.inviteToken, now);
  const action = String(body.action || '');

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

export function guestCallView(state, params = new URLSearchParams(), env = process.env, now = Date.now()) {
  const callId = String(params.get('callId') || '').trim();
  const inviteToken = String(params.get('t') || params.get('inviteToken') || '').trim();
  const guestId = String(params.get('guestId') || '').trim();
  const since = Number(params.get('since')) || 0;
  const c = findActiveCall(state, callId, inviteToken, now);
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
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#161d19;color:#f5f2eb;font-family:system-ui,-apple-system,sans-serif;padding:20px}.card{max-width:420px;width:100%;background:#1f2924;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:24px;text-align:center}h1{font-size:20px;margin:0 0 10px}p{margin:0 0 18px;color:#cbd5d0;line-height:1.45}a{display:inline-block;padding:10px 18px;border-radius:10px;background:#15803d;color:#fff;text-decoration:none;font-weight:700}</style>
</head><body><div class="card"><h1>📞 Reunião indisponível</h1><p>${esc(error || 'Esta reunião já terminou ou o link expirou.')}</p><a href="/">Ir para o Etnias.site</a></div></body></html>`;
  }
  const kindLabel = room.kind === 'audio' ? 'Reunião de voz' : 'Reunião de vídeo';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#121815;color:#f5f2eb;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;background:#19221d;border-bottom:1px solid rgba(255,255,255,.1)}
header strong{font-size:15px}header small{color:#a7b8b0;font-size:12px}
main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;gap:14px}
.join-card{max-width:420px;width:100%;background:#1b2520;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:12px}
.join-card h1{margin:0;font-size:20px}.join-card p{margin:0;font-size:13.5px;color:#c2d0c9}
.join-card input{width:100%;padding:11px 13px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:#101714;color:#fff;font-size:15px}
.btn{border:0;border-radius:11px;padding:11px 16px;font-weight:700;font-size:14px;cursor:pointer;color:#fff;background:#15803d}
.btn:disabled{opacity:.55;cursor:wait}.btn.is-sec{background:#2a3731}.btn.is-danger{background:#dc2626}.btn.is-off{background:#b45309}
.err{color:#fca5a5;font-size:13px;min-height:18px}
.stage{width:100%;max-width:1100px;display:none;flex-direction:column;gap:12px;flex:1}
.stage.is-on{display:flex}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;flex:1;align-content:center}
.tile{position:relative;background:#1c2520;border-radius:14px;overflow:hidden;aspect-ratio:16/10;border:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center}
.tile video{width:100%;height:100%;object-fit:cover;background:#000}
.tile .tag{position:absolute;left:10px;bottom:8px;background:rgba(0,0,0,.65);color:#fff;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:600}
.bar{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;padding:10px;background:#19221d;border-radius:14px;border:1px solid rgba(255,255,255,.1)}
.status{text-align:center;font-size:13px;color:#a7b8b0}
</style></head><body>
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
</main>
<script>
(() => {
  'use strict';
  const CALL_ID = ${JSON.stringify(callId)};
  const TOKEN = ${JSON.stringify(inviteToken)};
  const KIND = ${JSON.stringify(room.kind || 'video')};
  const $ = id => document.getElementById(id);
  let guestId = '', myKey = '', localStream = null, camTrack = null, screenTrack = null;
  let since = 0, iceServers = [], pollTimer = 0, beatTimer = 0, active = false;
  const peers = new Map();

  async function apiPost(body) {
    const r = await fetch('/api/reuniao', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callId: CALL_ID, inviteToken: TOKEN, ...(guestId ? { guestId } : {}), ...body })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Falha na conexão com a reunião.');
    return j;
  }
  async function apiGet() {
    const sp = new URLSearchParams({ callId: CALL_ID, t: TOKEN, guestId, since: String(since) });
    const r = await fetch('/api/reuniao?' + sp.toString(), { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'A reunião foi encerrada.');
    return j;
  }
  function makeTile(key, name, stream, muted) {
    let tile = document.querySelector('.tile[data-k="' + CSS.escape(key) + '"]');
    if (!tile) {
      tile = document.createElement('div');
      tile.className = 'tile';
      tile.dataset.k = key;
      const v = document.createElement('video');
      v.autoplay = true; v.playsInline = true; v.muted = !!muted;
      const tag = document.createElement('span');
      tag.className = 'tag';
      tile.append(v, tag);
      $('grid').append(tile);
    }
    tile.querySelector('.tag').textContent = name || 'Participante';
    const v = tile.querySelector('video');
    if (stream && v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
    return tile;
  }
  function removePeer(key) {
    const p = peers.get(key);
    if (p) { try { p.pc.close(); } catch {} peers.delete(key); }
    document.querySelector('.tile[data-k="' + CSS.escape(key) + '"]')?.remove();
  }
  async function waitIce(pc) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise(ok => {
      const t = setTimeout(ok, 2500);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } };
    });
  }
  function ensurePeer(key, name) {
    let p = peers.get(key);
    if (p) { makeTile(key, name, p.remote, false); return p; }
    const pc = new RTCPeerConnection({ iceServers });
    const remote = new MediaStream();
    p = { pc, remote, name };
    peers.set(key, p);
    if (localStream) localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    pc.ontrack = e => {
      remote.addTrack(e.track);
      makeTile(key, name, remote, false);
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) removePeer(key);
    };
    makeTile(key, name, remote, false);
    return p;
  }
  async function syncRoom(view) {
    if (view.iceServers) iceServers = view.iceServers;
    const room = view.room;
    if (!room) return;
    $('count').textContent = room.members.length + ' na sala';
    $('status').textContent = room.members.length > 1 ? 'Conectado à reunião (' + room.members.length + ' participantes)' : 'Aguardando outros participantes…';
    const me = room.members.find(m => m.key === myKey) || { key: myKey, joinedAt: Date.now() };
    const alive = new Set(room.members.map(m => m.key));
    for (const k of [...peers.keys()]) if (!alive.has(k)) removePeer(k);
    for (const m of room.members) {
      if (m.key === myKey) continue;
      const earlier = m.joinedAt < me.joinedAt || (m.joinedAt === me.joinedAt && m.key < me.key);
      const existed = peers.has(m.key);
      const p = ensurePeer(m.key, m.name);
      // Mesma regra de preview/calls.js: quem chegou depois envia a oferta para quem já estava antes.
      if (!existed && earlier) {
        try {
          const offer = await p.pc.createOffer();
          await p.pc.setLocalDescription(offer);
          await waitIce(p.pc);
          await apiPost({ action: 'guest_signal', to: m.key, type: 'offer', sdp: p.pc.localDescription.sdp });
        } catch {}
      }
    }
    for (const sig of (room.signals || [])) {
      since = Math.max(since, sig.seq || 0);
      const member = room.members.find(m => m.key === sig.from);
      const p = ensurePeer(sig.from, member?.name || 'Participante');
      try {
        if (sig.type === 'offer') {
          await p.pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
          const ans = await p.pc.createAnswer();
          await p.pc.setLocalDescription(ans);
          await waitIce(p.pc);
          await apiPost({ action: 'guest_signal', to: sig.from, type: 'answer', sdp: p.pc.localDescription.sdp });
        } else if (sig.type === 'answer' && p.pc.signalingState === 'have-local-offer') {
          await p.pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
        }
      } catch {}
    }
  }
  async function pollLoop() {
    if (!active) return;
    try {
      const view = await apiGet();
      if (!view.joined) { leave('Você foi desconectado ou a reunião terminou.'); return; }
      await syncRoom(view);
    } catch (e) {
      leave(e.message || 'Esta reunião terminou.');
      return;
    }
    pollTimer = setTimeout(pollLoop, 1800);
  }
  function leave(msg) {
    if (!active) return;
    active = false;
    clearTimeout(pollTimer); clearInterval(beatTimer);
    if (guestId) {
      const payload = JSON.stringify({ callId: CALL_ID, inviteToken: TOKEN, guestId, action: 'guest_leave' });
      try { navigator.sendBeacon('/api/reuniao', new Blob([payload], { type: 'application/json' })); } catch {}
    }
    for (const k of [...peers.keys()]) removePeer(k);
    localStream?.getTracks().forEach(t => t.stop());
    screenTrack?.stop();
    $('status').textContent = msg || 'Você saiu da reunião.';
    $('grid').replaceChildren();
    $('join-form').style.display = 'flex';
    $('stage').classList.remove('is-on');
    $('join-btn').disabled = false;
  }

  $('join-form').onsubmit = async e => {
    e.preventDefault();
    const name = $('guest-name').value.trim();
    if (name.length < 2) { $('join-err').textContent = 'Informe seu nome.'; return; }
    $('join-err').textContent = '';
    $('join-btn').disabled = true;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: KIND === 'video' ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : false
      });
      camTrack = localStream.getVideoTracks()[0] || null;
      const joined = await apiPost({ action: 'guest_join', guestName: name });
      guestId = joined.guestId;
      myKey = joined.guestKey;
      active = true;
      $('join-form').style.display = 'none';
      $('stage').classList.add('is-on');
      makeTile(myKey, name + ' (você)', localStream, true);
      const view = await apiGet();
      await syncRoom(view);
      beatTimer = setInterval(() => { if (active) apiPost({ action: 'guest_beat' }).catch(() => {}); }, 8000);
      pollTimer = setTimeout(pollLoop, 1500);
    } catch (err) {
      localStream?.getTracks().forEach(t => t.stop());
      localStream = null;
      $('join-err').textContent = err.message || 'Não foi possível acessar câmera/microfone.';
      $('join-btn').disabled = false;
    }
  };

  $('btn-mic').onclick = () => {
    const t = localStream?.getAudioTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    $('btn-mic').classList.toggle('is-off', !t.enabled);
    $('btn-mic').textContent = t.enabled ? '🎤 Microfone' : '🔇 Microfone off';
  };
  $('btn-cam').onclick = () => {
    const t = camTrack || localStream?.getVideoTracks()[0];
    if (!t) return;
    t.enabled = !t.enabled;
    $('btn-cam').classList.toggle('is-off', !t.enabled);
    $('btn-cam').textContent = t.enabled ? '📷 Câmera' : '🚫 Câmera off';
  };
  $('btn-screen').onclick = async () => {
    if (screenTrack) {
      screenTrack.stop(); screenTrack = null;
      if (camTrack) {
        peers.forEach(p => { const s = p.pc.getSenders().find(x => x.track?.kind === 'video'); s?.replaceTrack(camTrack); });
        makeTile(myKey, $('guest-name').value.trim() + ' (você)', localStream, true);
      }
      $('btn-screen').classList.remove('is-off');
      $('btn-screen').textContent = '🖥️ Tela';
      return;
    }
    try {
      const ds = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenTrack = ds.getVideoTracks()[0];
      peers.forEach(p => { const s = p.pc.getSenders().find(x => x.track?.kind === 'video'); s?.replaceTrack(screenTrack); });
      screenTrack.onended = () => $('btn-screen').click();
      $('btn-screen').classList.add('is-off');
      $('btn-screen').textContent = '🖥️ Parar tela';
    } catch {}
  };
  $('btn-leave').onclick = () => leave('Você saiu da reunião.');
  window.addEventListener('beforeunload', () => leave());
})();
</script></body></html>`;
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
        const state = await readState();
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
      const state = await readState();
      const view = guestCallView(state, new URLSearchParams({ callId, t: inviteToken }), process.env);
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
