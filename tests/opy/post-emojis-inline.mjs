import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const uiJs = await readFile(resolve('preview/ui.js'), 'utf8');
const css = await readFile(resolve('preview/components.css'), 'utf8');

assert.match(uiJs, /addEventListener\('opy:attach-emoji'/, 'ui.js deve interceptar opy:attach-emoji no compositor');
assert.match(uiJs, /stopImmediatePropagation\(\)/, 'ui.js deve impedir que o emoji seja anexado como foto do post');
assert.match(uiJs, /insertAtCursor\(field, tok\)/, 'ui.js deve inserir o token do emoji diretamente no texto do post');
assert.match(css, /\.opy-emoji-tabs::-webkit-scrollbar/, 'components.css deve esconder a scrollbar que cortava as abas do seletor de emojis');

console.log('OK post-emojis-inline: emojis inseridos no texto do post (igual comentários) + abas limpas.');
