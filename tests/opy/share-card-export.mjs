import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const shareCard = await readFile(resolve('preview/share-card.js'), 'utf8');
const exportPhp = await readFile(resolve('scripts/export-opy-preview.php'), 'utf8');
const pagePhp = await readFile(resolve('preview/page.php'), 'utf8');

assert.match(shareCard, /etnias\.site/, 'share-card.js deve estampar a marca etnias.site');
assert.match(shareCard, /\/assets\/opy\/etnias-logo\.png/, 'share-card.js deve incluir o logo oficial do Etnias');
assert.match(shareCard, /navigator\.canShare/, 'share-card.js deve suportar compartilhamento nativo de imagem (Instagram/WhatsApp)');
assert.match(shareCard, /window\.OpyShareCard\s*=/, 'share-card.js deve expor window.OpyShareCard');
assert.match(exportPhp, /'share-card\.js'/, 'export-opy-preview.php deve empacotar share-card.js');
assert.match(pagePhp, /share-card\.js\?v=/, 'page.php deve carregar share-card.js');

console.log('OK share-card-export: cartão de compartilhamento PNG (etnias.site) validado.');
