import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE_INDIGENOUS_GLOSSARIES } from '../../preview/server/indigenous-glossaries.mjs';
import { translatePostText } from '../../preview/server/translate.mjs';

test('glossários base de Tupi Antigo (tpw), Aruaque (arw), Terena (ter) e Nheengatu (yrl) traduzem imediatamente', async () => {
  for (const code of ['tpw', 'arw', 'ter', 'yrl']) {
    assert.ok(Object.keys(BASE_INDIGENOUS_GLOSSARIES[code] || {}).length >= 80, `${code} tem glossário base rico`);
  }
  const tpw = await translatePostText({ text: 'Olá comunidade indígena, bem-vindos à nossa aldeia digital!', target: 'tpw', accountId: 'u1' });
  assert.equal(tpw.partialGlossary, true);
  assert.ok(tpw.hits >= 3, `Tupi Antigo traduziu ${tpw.hits} termos: ${tpw.translated}`);
  assert.match(tpw.translated, /taba/i);

  const arw = await translatePostText({ text: 'Olá comunidade, cuidamos da nossa floresta e água!', target: 'arw', accountId: 'u1' });
  assert.equal(arw.partialGlossary, true);
  assert.match(arw.translated, /konoko/i);
  assert.match(arw.translated, /oni/i);

  const ter = await translatePostText({ text: 'Bom dia povo, nossa aldeia e floresta!', target: 'ter', accountId: 'u1' });
  assert.equal(ter.partialGlossary, true);
  assert.match(ter.translated, /xâne/i);
  assert.match(ter.translated, /ípi/i);
});
