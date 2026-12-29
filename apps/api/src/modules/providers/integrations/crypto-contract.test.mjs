import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url)) });
const { inspectContractCode } = require('./crypto-contract.provider.ts');

test('различает код контракта, пустой код и недоступный RPC', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async (url) => {
    if (String(url).includes('ethereum-rpc')) return new Response(JSON.stringify({ result: '0x6001' }));
    if (String(url).includes('bsc-rpc')) return new Response(JSON.stringify({ result: '0x' }));
    return new Response('', { status: 503 });
  };
  const result = await inspectContractCode('0x0000000000000000000000000000000000000001');
  assert.deepEqual(result.find((value) => value.chain === 'ETH'), { chain: 'ETH', status: 'contract', bytecodeBytes: 2 });
  assert.deepEqual(result.find((value) => value.chain === 'BNB'), { chain: 'BNB', status: 'no_code', bytecodeBytes: 0 });
  assert.equal(result.find((value) => value.chain === 'BASE').status, 'unavailable');
});

test('не отправляет некорректный адрес в RPC', async () => {
  await assert.rejects(inspectContractCode('not-an-address'), /EVM/);
});
