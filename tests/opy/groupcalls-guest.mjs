import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCallAction, groupCallsView } from '../../preview/server/groupcalls.mjs';
import { guestCallAction, guestCallView } from '../../preview/server/groupcalls-guest.mjs';

test('Reunião com convidado externo sem conta: entra com token, troca sinal WebRTC com membro e expira ao encerrar', () => {
  const host = { id: 'host-1', name: 'Karuã' };
  const state = {
    accounts: [host],
    chatGroups: [{ id: 'grp-1', name: 'Reunião Lideranças', members: ['id:host-1'] }],
    groupCalls: [],
  };

  const started = groupCallAction(state, host, { action: 'gcall_start', groupKey: 'group:grp-1', kind: 'video' }, 1000);
  const callId = started.callId;
  const call = state.groupCalls.find(c => c.id === callId);
  assert.ok(call?.inviteToken, 'chamada deve gerar inviteToken');

  // Token inválido bloqueado
  assert.throws(
    () => guestCallAction(state, { action: 'guest_join', callId, inviteToken: 'tokeninvalido', guestName: 'Visitante' }, 1100),
    err => err.status === 403
  );

  // Convidada externa entra sem conta no Etnias
  const joined = guestCallAction(state, {
    action: 'guest_join',
    callId,
    inviteToken: call.inviteToken,
    guestName: 'Maria Convidada',
  }, 1200);
  assert.equal(joined.ok, true);
  assert.ok(joined.guestKey.startsWith('ext:'));
  assert.equal(joined.room.members.length, 2);

  // Membro do Etnias enxerga a convidada externa na sala
  const hostView = groupCallsView(state, host, new URLSearchParams(), {}, 1300);
  assert.ok(hostView.calls[0].members.some(m => m.key === joined.guestKey && m.name.includes('Maria Convidada')));

  // Troca bidirecional de sinais WebRTC (convidada -> anfitrião -> convidada)
  guestCallAction(state, {
    action: 'guest_signal',
    callId,
    inviteToken: call.inviteToken,
    guestId: joined.guestId,
    to: 'id:host-1',
    type: 'offer',
    sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n',
  }, 1400);
  const hostView2 = groupCallsView(state, host, new URLSearchParams('since=0'), {}, 1450);
  assert.equal(hostView2.calls[0].signals.length, 1);
  assert.equal(hostView2.calls[0].signals[0].from, joined.guestKey);

  groupCallAction(state, host, {
    action: 'gcall_signal',
    callId,
    to: joined.guestKey,
    type: 'answer',
    sdp: 'v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\n',
  }, 1500);
  const guestView = guestCallView(state, new URLSearchParams({ callId, t: call.inviteToken, guestId: joined.guestId, since: '0' }), {}, 1550);
  assert.equal(guestView.joined, true);
  assert.equal(guestView.room.signals.length, 1);
  assert.equal(guestView.room.signals[0].type, 'answer');

  // Saída e expiração automática ao encerrar a sala
  guestCallAction(state, { action: 'guest_leave', callId, inviteToken: call.inviteToken, guestId: joined.guestId }, 1600);
  groupCallAction(state, host, { action: 'gcall_leave', callId }, 1700);
  assert.throws(
    () => guestCallView(state, new URLSearchParams({ callId, t: call.inviteToken }), {}, 1800),
    err => err.status === 404
  );
});
