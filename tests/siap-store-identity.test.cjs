const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { join } = require('node:path');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const manifest = JSON.parse(read('extensions/assistente-siap/manifest.json'));
const id = [...createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest().subarray(0, 16)]
  .flatMap((byte) => [byte >> 4, byte & 15])
  .map((nibble) => 'abcdefghijklmnop'[nibble])
  .join('');
const listing = `https://chromewebstore.google.com/detail/assistente-siap-do-profes/${id}`;

test('the extension update keeps the existing Chrome Web Store ID', () => {
  assert.equal(id, 'fgpjjlikinpcjpmmjehbgbfonnbfibnc');
});

test('Carômetro installation links open the same Chrome Web Store listing', () => {
  assert.match(read('carometro-config.js'), new RegExp(`siapAssistantStoreUrl: '${listing}'`));
  assert.match(read('platform-owner-dashboard.js'), new RegExp(`href="${listing}"[^>]*>Ver página pública`));
  assert.match(read('assistente-siap.html'), new RegExp(`href="${listing}"[^>]*>Instalar Assistente SIAP`));
  assert.match(read('regular-exam.js'), /install\.href = window\.CAROMETRO_RUNTIME_CONFIG\?\.siapAssistantStoreUrl/);
});
