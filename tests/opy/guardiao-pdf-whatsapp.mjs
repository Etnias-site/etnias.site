import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sendWahaFile } from '../../preview/server/whatsapp.mjs';
import { sendGuardiaoWhatsAppFile } from '../../preview/server/guardiao-alerts.mjs';

const PDF_FILES = [
  'Guardiao-da-Floresta-Apresentacao.pdf',
  'Guardiao-da-Floresta-Guia-Liderancas.pdf',
  'Guardiao-da-Floresta-Mapa-de-Abas-e-Botoes.pdf'
];

// 1. Servidor estático precisa reconhecer .pdf (application/pdf) para não devolver 404.
const serverCode = await readFile(resolve('scripts/opy-preview-server.mjs'), 'utf8');
assert.match(serverCode, /'\.pdf'\s*:\s*'application\/pdf'/, 'scripts/opy-preview-server.mjs deve servir .pdf como application/pdf');

// 2. Os 3 PDFs oficiais precisam existir em public_html/assets/opy/docs/.
for (const name of PDF_FILES) {
  const info = await stat(resolve('public_html/assets/opy/docs', name));
  assert.ok(info.isFile() && info.size > 10_000, `PDF oficial ausente ou vazio: ${name}`);
}

// 3. sendWahaFile envia payload correto para /api/sendFile com base64.
const wahaCalls = [];
const mockWahaFetch = async (url, opts) => {
  wahaCalls.push({ url, opts });
  if (String(url).includes('/api/contacts/check-exists')) {
    return { ok: true, status: 200, json: async () => ({ numberExists: true, chatId: '5591988887777@c.us' }) };
  }
  return { ok: true, status: 200, json: async () => ({ id: 'msg-pdf-1', ok: true }) };
};
const wahaEnv = { OPY_WHATSAPP_WAHA_URL: 'http://whatsapp:3000', OPY_WHATSAPP_WAHA_KEY: 'test-key' };
const r1 = await sendWahaFile('+5591988887777', {
  filename: 'Guardiao-da-Floresta-Guia-Liderancas.pdf',
  mimetype: 'application/pdf',
  data: Buffer.from('%PDF-1.4 test').toString('base64'),
  caption: 'Guia Passo a Passo'
}, wahaEnv, mockWahaFetch);
assert.equal(r1.ok, true);
const sendCall = wahaCalls.find(c => String(c.url).endsWith('/api/sendFile'));
assert.ok(sendCall, 'sendWahaFile deve chamar /api/sendFile');
const parsedBody = JSON.parse(sendCall.opts.body);
assert.equal(parsedBody.chatId, '5591988887777@c.us');
assert.equal(parsedBody.file.mimetype, 'application/pdf');
assert.equal(parsedBody.file.filename, 'Guardiao-da-Floresta-Guia-Liderancas.pdf');
assert.ok(parsedBody.file.data.length > 5);

// 4. sendGuardiaoWhatsAppFile usa Meta Cloud API (type: document) quando configurada e cai para WAHA se só WAHA estiver ativo.
const cloudCalls = [];
const mockCloudFetch = async (url, opts) => {
  cloudCalls.push({ url, opts });
  return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.1' }] }) };
};
const rCloud = await sendGuardiaoWhatsAppFile({
  toPhone: '+5591988887777',
  filename: 'Guardiao-da-Floresta-Mapa-de-Abas-e-Botoes.pdf',
  url: 'https://etnias.site/assets/opy/docs/Guardiao-da-Floresta-Mapa-de-Abas-e-Botoes.pdf',
  caption: 'Mapa de Abas'
}, { env: { OPY_WHATSAPP_TOKEN: 'tok', OPY_WHATSAPP_PHONE_ID: '12345' }, fetchImpl: mockCloudFetch });
assert.equal(rCloud.ok, true);
assert.equal(rCloud.provider, 'whatsapp_cloud');
assert.equal(JSON.parse(cloudCalls[0].opts.body).type, 'document');

const rWaha = await sendGuardiaoWhatsAppFile({
  toPhone: '+5591988887777',
  filename: 'Guardiao-da-Floresta-Apresentacao.pdf',
  dataBase64: Buffer.from('%PDF-1.4').toString('base64'),
  caption: 'Apresentação'
}, { env: wahaEnv, fetchImpl: mockWahaFetch });
assert.equal(rWaha.ok, true);
assert.equal(rWaha.provider, 'waha');

console.log('OK guardiao-pdf-whatsapp: servidor .pdf + anexo WAHA/Cloud validados.');
