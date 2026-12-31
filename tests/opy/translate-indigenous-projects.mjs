import test from 'node:test';
import assert from 'node:assert/strict';
import { translatePostText, TRANSLATE_TARGETS } from '../../preview/server/translate.mjs';
import { i18nAction, languagesOf } from '../../preview/server/i18n.mjs';

test('TRANSLATE_TARGETS inclui Aruaque (Arawak / Aruák), Terena, Nheengatu e Tupi Antigo em modo colaborativo', async () => {
  const codes = TRANSLATE_TARGETS.map(t => t.code);
  for (const code of ['arw', 'ter', 'yrl', 'tpw']) {
    assert.ok(codes.includes(code), `Idioma ${code} presente no seletor de tradução`);
  }
  const arw = await translatePostText({ text: 'Olá', target: 'arw', accountId: 'u1' });
  assert.equal(arw.projectMode, true);
  assert.match(arw.targetLabel, /Aruaque/);
  const arwApproved = await translatePostText({ text: 'Olá', target: 'arw', accountId: 'u1', approvedDict: { 'Olá': 'Káti' } });
  assert.equal(arwApproved.projectMode, false);
  assert.equal(arwApproved.translated, 'Káti');
});

test('i18n_lang_add suporta enabled:true e badge 🌿 automático para línguas indígenas', () => {
  const admin = { id: 'adm1', name: 'Admin', username: 'admin' };
  const state = { accounts: [admin] };
  const env = { OPY_ADMIN_IDS: 'adm1' };
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'arw', name: 'Aruaque (Arawak / Aruák)', badge: '🌿', enabled: true }, env);
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'yrl', name: 'Nheengatu (Ñe’ẽgatu)', badge: '🌿', enabled: true }, env);
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'tpw', name: 'Tupi Antigo', badge: '🌿', enabled: true }, env);
  const langs = languagesOf(state);
  const arw = langs.find(l => l.code === 'arw');
  assert.ok(arw && arw.enabled && arw.badge === '🌿');
  assert.ok(langs.some(l => l.code === 'yrl' && l.badge === '🌿'));
  assert.ok(langs.some(l => l.code === 'tpw' && l.badge === '🌿'));
});
