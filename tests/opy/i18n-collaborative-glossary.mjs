import test from 'node:test';
import assert from 'node:assert/strict';
import { i18nAction } from '../../preview/server/i18n.mjs';
import { translatePostText } from '../../preview/server/translate.mjs';

test('i18n_glossary_add publica termos em Aruaque/Nheengatu/Tupi Antigo e translatePostText aplica glossário ao vivo', async () => {
  const admin = { id: 'adm1', name: 'Admin', username: 'admin' };
  const state = { accounts: [admin] };
  const env = { OPY_ADMIN_IDS: 'adm1' };
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'yrl', name: 'Nheengatu (Ñe’ẽgatu)', badge: '🌿', enabled: true }, env);
  const res = i18nAction(state, admin, { action: 'i18n_glossary_add', lang: 'yrl', source: 'floresta', text: 'kaá' }, env);
  assert.equal(res.approved, true);
  assert.equal(state.i18n.approved.yrl.floresta, 'kaá');

  const out = await translatePostText({
    text: 'Cuidamos da nossa floresta viva!',
    target: 'yrl',
    accountId: 'adm1',
    approvedDict: state.i18n.approved.yrl
  });
  assert.equal(out.partialGlossary, true);
  assert.equal(out.hits, 1);
  assert.equal(out.translated, 'Cuidamos da nossa kaá viva!');
});
