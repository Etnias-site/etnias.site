(() => {
  'use strict';
  const body = document.body;
  const CALL_ID = body.dataset.callId || '';
  const TOKEN = body.dataset.token || '';
  const KIND = body.dataset.kind || 'video';
  if (!CALL_ID || !TOKEN) return;

  const $ = id => document.getElementById(id);
  const joinForm = $('join-form');
  if (!joinForm) return;

  let guestId = '', myKey = '', localStream = null, camTrack = null, screenTrack = null;
  let since = 0, iceServers = [], pollTimer = 0, beatTimer = 0, active = false;
  const peers = new Map();

  async function apiPost(payload) {
    const r = await fetch('/api/reuniao', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callId: CALL_ID, inviteToken: TOKEN, ...(guestId ? { guestId } : {}), ...payload })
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
      v.autoplay = true;
      v.playsInline = true;
      v.muted = !!muted;
      if (!muted) { try { v.volume = 1; } catch {} }
      const tag = document.createElement('span');
      tag.className = 'tag';
      tile.append(v, tag);
      $('grid').append(tile);
    }
    tile.querySelector('.tag').textContent = name || 'Participante';
    const v = tile.querySelector('video');
    if (stream && v.srcObject !== stream) {
      v.srcObject = stream;
      v.play().catch(() => {});
    }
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
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); }
      };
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
    $('status').textContent = room.members.length > 1
      ? 'Conectado à reunião (' + room.members.length + ' participantes)'
      : 'Aguardando outros participantes…';
    const me = room.members.find(m => m.key === myKey) || { key: myKey, joinedAt: Date.now() };
    const alive = new Set(room.members.map(m => m.key));
    for (const k of [...peers.keys()]) if (!alive.has(k)) removePeer(k);
    for (const m of room.members) {
      if (m.key === myKey) continue;
      const earlier = m.joinedAt < me.joinedAt || (m.joinedAt === me.joinedAt && m.key < me.key);
      const existed = peers.has(m.key);
      const p = ensurePeer(m.key, m.name);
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
    clearTimeout(pollTimer);
    clearInterval(beatTimer);
    if (guestId) {
      const payload = JSON.stringify({ callId: CALL_ID, inviteToken: TOKEN, guestId, action: 'guest_leave' });
      try { navigator.sendBeacon('/api/reuniao', new Blob([payload], { type: 'application/json' })); } catch {}
    }
    for (const k of [...peers.keys()]) removePeer(k);
    localStream?.getTracks().forEach(t => t.stop());
    screenTrack?.stop();
    $('status').textContent = msg || 'Você saiu da reunião.';
    $('grid').replaceChildren();
    joinForm.style.display = 'flex';
    $('stage').classList.remove('is-on');
    $('join-btn').disabled = false;
  }

  joinForm.onsubmit = async e => {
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
      joinForm.style.display = 'none';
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
      screenTrack.stop();
      screenTrack = null;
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
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && active) apiPost({ action: 'guest_beat' }).catch(() => {});
  });
  window.addEventListener('beforeunload', () => leave());
})();
