import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const storiesJs = await readFile(resolve('preview/stories.js'), 'utf8');
assert.match(storiesJs, /function paintRichText\(/, 'stories.js deve definir paintRichText');
assert.match(storiesJs, /S\.linkified\(/, 'stories.js deve usar S.linkified para renderizar emojis :etnia_XX: e reações');
assert.match(storiesJs, /OpyUI\?\.stickerize/, 'stories.js deve usar OpyUI.stickerize para figurinhas [Nome]');
assert.match(storiesJs, /paintRichText\(el\.caption, it\.text \|\| '', !it\.media\)/, 'show() deve renderizar legenda/texto do story com paintRichText');
assert.doesNotMatch(storiesJs, /el\.caption\.textContent\s*=\s*it\.text/, 'stories.js não deve mais jogar it.text cru em textContent');

console.log('OK stories-emojis-rich: emojis e figurinhas nos stories renderizados como imagem.');
