import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { readJsonLimited } = require('../../common/read-json-limited.ts');

test('читает корректный JSON', async () => {
  assert.deepEqual(await readJsonLimited(new Response('{"value":1}'), 'source'), { value: 1 });
});

test('останавливает поток при превышении ограничения', async () => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(9 * 1024 * 1024)); },
    cancel() { cancelled = true; },
  });
  await assert.rejects(readJsonLimited(new Response(body), 'source'), /лимит/);
  assert.equal(cancelled, true);
});
