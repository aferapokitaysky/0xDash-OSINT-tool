import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url)) });
const { CryptoLabelsProvider } = require('./crypto-labels.provider.ts');
const address = '0x0000000000000000000000000000000000000001';

test('Dune возвращает метки только для запрошенного адреса', async (t) => {
  const previous = globalThis.fetch;
  const queryId = process.env.DUNE_LABELS_QUERY_ID;
  t.after(() => { globalThis.fetch = previous; if (queryId === undefined) delete process.env.DUNE_LABELS_QUERY_ID; else process.env.DUNE_LABELS_QUERY_ID = queryId; });
  process.env.DUNE_LABELS_QUERY_ID = '123';
  let requestUrl;
  globalThis.fetch = async (url) => { requestUrl = new URL(String(url)); return new Response(JSON.stringify({ result: { rows: [{ address, name: 'Example' }] } })); };
  const provider = new CryptoLabelsProvider({ apiKey: 'test-key', retry: { retries: 0 } });
  const result = await provider.run({ entityKind: 'CRYPTO_WALLET', value: address });
  assert.equal(result.status, 'OK');
  assert.equal(result.data.labels[0].name, 'Example');
  assert.equal(requestUrl.searchParams.get('filters'), `address = '${address}'`);
  assert.equal(requestUrl.searchParams.has('api_key'), false);
});

test('Dune отклоняет чужой адрес из ответа', async (t) => {
  const previous = globalThis.fetch;
  const queryId = process.env.DUNE_LABELS_QUERY_ID;
  t.after(() => { globalThis.fetch = previous; if (queryId === undefined) delete process.env.DUNE_LABELS_QUERY_ID; else process.env.DUNE_LABELS_QUERY_ID = queryId; });
  process.env.DUNE_LABELS_QUERY_ID = '123';
  globalThis.fetch = async () => new Response(JSON.stringify({ result: { rows: [{ address: '0x0000000000000000000000000000000000000002' }] } }));
  const provider = new CryptoLabelsProvider({ apiKey: 'test-key', retry: { retries: 0 } });
  const result = await provider.run({ entityKind: 'CRYPTO_WALLET', value: address });
  assert.equal(result.status, 'ERROR');
});
