import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url)) });
const { CryptoAmlProvider } = require('./crypto-aml.provider.ts');

test('Chainabuse передаёт адрес и ключ в заголовке, а не в URL', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let requested; let options;
  globalThis.fetch = async (url, init) => { requested = new URL(String(url)); options = init; return new Response(JSON.stringify({ reports: [] })); };
  const provider = new CryptoAmlProvider({ apiKey: 'test-key', retry: { retries: 0 } });
  const result = await provider.run({ entityKind: 'CRYPTO_WALLET', value: '0x123' });
  assert.equal(result.status, 'OK');
  assert.equal(requested.searchParams.get('address'), '0x123');
  assert.equal(requested.toString().includes('test-key'), false);
  assert.equal(options.headers.Authorization, `Basic ${Buffer.from('test-key:test-key').toString('base64')}`);
});

test('ошибка Chainabuse не превращается в отсутствие жалоб', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response('', { status: 401 });
  const provider = new CryptoAmlProvider({ apiKey: 'test-key', retry: { retries: 0 } });
  const result = await provider.run({ entityKind: 'CRYPTO_WALLET', value: '0x123' });
  assert.equal(result.status, 'ERROR');
});
