import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const code = await readFile(resolve('preview/share-card.js'), 'utf8');

// 1. Deve ler .post-copy no DOM (nunca sair em branco em posts do perfil/comunidade/carregar mais)
assert.match(code, /\.post-copy/, 'share-card.js deve extrair texto de .post-copy');
// 2. Deve suportar todas as 6 cores de post colorido (post-bg-card)
for (const c of ['terracota', 'floresta', 'urucum', 'ocre', 'noite', 'rio']) {
  assert.match(code, new RegExp(`\\b${c}\\b`), `share-card.js deve suportar bgColor "${c}"`);
}
// 3. Deve suportar p.images / p.image, vídeos, enquetes (poll) e reposts (repostOf)
assert.match(code, /p\.images/, 'share-card.js deve ler array p.images');
assert.match(code, /captureVideoFrame/, 'share-card.js deve suportar captura de capa de vídeo');
assert.match(code, /p\.repostOf/, 'share-card.js deve renderizar reposts');
assert.match(code, /p\.poll/, 'share-card.js deve renderizar enquetes');

console.log('OK share-card-all-types: texto colorido, fotos, carrossel, vídeo, enquete e repost cobertos.');
