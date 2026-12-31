import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translatePostText, TRANSLATE_TARGETS } from '../../preview/server/translate.mjs';
import { INDIGENOUS_PRESETS, i18nAction, i18nView, sourceStrings } from '../../preview/server/i18n.mjs';

test('translatePostText preserva @menções, #hashtags, URLs e :etnia_01:', async () => {
  const calls = [];
  const mockFetch = async (url) => {
    calls.push(String(url));
    const q = new URL(url).searchParams.get('q') || '';
    const tl = new URL(url).searchParams.get('tl') || 'en';
    const out = q.replace('Olá comunidade', tl === 'gn' ? 'Maitei tekoha' : 'Hello community');
    return { ok: true, json: async () => [[[out, q]], null, 'pt'] };
  };
  const res = await translatePostText({
    text: 'Olá comunidade @maria #floresta :etnia_01: https://etnias.site/p/1',
    target: 'gn',
    accountId: 'acc-test-1',
    fetchImpl: mockFetch
  });
  assert.equal(res.targetLang, 'gn');
  assert.equal(res.targetLabel, 'Guarani');
  assert.equal(res.sourceLang, 'pt');
  assert.equal(res.translated, 'Maitei tekoha @maria #floresta :etnia_01: https://etnias.site/p/1');
  assert.equal(calls.length, 1);

  // Cache hit: não faz segunda chamada externa
  const cached = await translatePostText({
    text: 'Olá comunidade @maria #floresta :etnia_01: https://etnias.site/p/1',
    target: 'gn',
    accountId: 'acc-test-1',
    fetchImpl: mockFetch
  });
  assert.equal(cached.translated, res.translated);
  assert.equal(calls.length, 1);
});

test('TRANSLATE_TARGETS inclui Português, English, Español, Guarani, Quechua e Aimará', () => {
  const codes = TRANSLATE_TARGETS.map(t => t.code);
  for (const code of ['pt', 'en', 'es', 'gn', 'qu', 'ay']) {
    assert.ok(codes.includes(code), `Idioma ${code} disponível para tradução de posts`);
  }
});

test('INDIGENOUS_PRESETS inclui Guarani, Aruaque, Terena, Nheengatu e Tupi Antigo', () => {
  const codes = INDIGENOUS_PRESETS.map(p => p.code);
  for (const code of ['gn', 'arw', 'ter', 'yrl', 'tpw']) {
    assert.ok(codes.includes(code), `Preset indígena ${code} presente`);
  }
  const arw = INDIGENOUS_PRESETS.find(p => p.code === 'arw');
  assert.match(arw.note, /Terena/i);
  assert.equal(arw.status, 'projeto_escrita');
});

test('catálogos completos de interface (en, es, gn) cobrem source.json', () => {
  const src = sourceStrings();
  assert.ok(src.length > 2000, `source.json tem ${src.length} frases`);
  for (const code of ['en', 'es', 'gn']) {
    const cat = JSON.parse(readFileSync(new URL(`../../preview/i18n/${code}.json`, import.meta.url), 'utf8'));
    const covered = src.filter(s => typeof cat[s] === 'string' && cat[s].length > 0).length;
    assert.ok(covered / src.length >= 0.95, `${code}.json cobre ${covered}/${src.length} frases`);
  }
});

test('adicionar Guarani (gn), Aruaque (arw), Nheengatu (yrl) e Tupi Antigo (tpw) no Admin funciona e Guarani já carrega catálogo pronto', () => {
  const admin = { id: 'adm1', name: 'Admin', username: 'admin', isAdmin: true };
  const state = { accounts: [admin] };
  const env = { OPY_ADMIN_IDS: 'adm1' };
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'gn', name: 'Guarani' }, env);
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'arw', name: 'Aruaque' }, env);
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'yrl', name: 'Nheengatu' }, env);
  i18nAction(state, admin, { action: 'i18n_lang_add', code: 'tpw', name: 'Tupi Antigo' }, env);
  const view = i18nView(state, admin, env);
  const gn = view.languages.find(l => l.code === 'gn');
  const arw = view.languages.find(l => l.code === 'arw');
  assert.equal(gn.hasCatalog, true, 'Guarani já tem catálogo pronto no repositório');
  assert.ok(gn.catalogCount > 2000, `Guarani já tem ${gn.catalogCount} frases no catálogo`);
  assert.equal(arw.hasCatalog, false, 'Aruaque inicia como projeto colaborativo de escrita');
  assert.ok(Array.isArray(view.indigenousPresets) && view.indigenousPresets.length >= 5);
});
