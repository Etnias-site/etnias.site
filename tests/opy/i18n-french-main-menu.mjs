import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { i18nAction, sourceStrings } from '../../preview/server/i18n.mjs';

test('catálogo completo de Français (fr) cobre source.json e set_locale aceita fr', () => {
  const src = sourceStrings();
  const fr = JSON.parse(readFileSync(new URL('../../preview/i18n/fr.json', import.meta.url), 'utf8'));
  const covered = src.filter(s => typeof fr[s] === 'string' && fr[s].length > 0).length;
  assert.ok(covered / src.length >= 0.99, `fr.json cobre ${covered}/${src.length} frases`);

  const user = { id: 'u-fr', name: 'Jean', username: 'jean' };
  const state = { accounts: [user] };
  i18nAction(state, user, { action: 'set_locale', locale: 'fr' }, {});
  assert.equal(user.locale, 'fr');
});
