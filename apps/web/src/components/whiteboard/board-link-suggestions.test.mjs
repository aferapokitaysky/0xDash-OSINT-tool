import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestBoardLinks } from './board-link-suggestions.ts';

const result = (data, status = 'OK', fetchedAt = '2026-01-01') => ({ id: 'r', provider: 'dns', status, data, fetchedAt, durationMs: 1 });
const node = (id, kind, label, results = []) => ({ id, kind, label, results });

test('предлагает точное совпадение с источником и не создаёт связь автоматически', () => {
  const nodes = [node('domain', 'DOMAIN', 'example.com', [result({ addresses: ['192.0.2.1'] })]), node('ip', 'IP', '192.0.2.1')];
  const edges = [];
  const suggestions = suggestBoardLinks(nodes, edges);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].field, 'addresses');
  assert.equal(suggestions[0].provider, 'dns');
  assert.deepEqual(edges, []);
  assert.deepEqual(suggestBoardLinks(nodes, [{ source: 'ip', target: 'domain', relation: 'existing' }]), []);
});

test('пропускает ошибки, частичные совпадения и совпадение с собой', () => {
  const nodes = [node('a', 'DOMAIN', 'example.com', [result({ address: '192.0.2.1' }, 'ERROR'), result({ address: 'prefix 192.0.2.1' }), result({ name: 'example.com' })]), node('b', 'IP', '192.0.2.1')];
  assert.deepEqual(suggestBoardLinks(nodes, []), []);
});

test('повторная проверка с теми же данными сохраняет ключ предложения', () => {
  const nodes = [node('a', 'DOMAIN', 'example.com', [result({ address: '192.0.2.1' })]), node('b', 'IP', '192.0.2.1')];
  const first = suggestBoardLinks(nodes, [])[0].key;
  nodes[0].results[0].fetchedAt = '2026-01-02';
  assert.equal(suggestBoardLinks(nodes, [])[0].key, first);
});

test('повторяющиеся поля группируются с сохранением провайдеров', async () => {
  const { findRepeatedResultFields } = await import('./board-link-suggestions.ts');
  const input = [
    { provider: 'a', fields: [['ip', '192.0.2.1'], ['state', 'active']] },
    { provider: 'b', fields: [['ip', '192.0.2.1'], ['different', 'active']] },
    { provider: 'a', fields: [['ip', '192.0.2.1']] },
  ];
  assert.deepEqual(findRepeatedResultFields(input), [{ field: 'ip', value: '192.0.2.1', providers: ['a', 'b'] }]);
});

test('похожие компании предлагаются для проверки без объединения', async () => {
  const { findPotentialEntityDuplicates } = await import('./board-link-suggestions.ts');
  const nodes = [node('a', 'COMPANY', 'RouterHosting LLC'), node('b', 'COMPANY', 'ROUTERHOSTING - RouterHosting LLC'), node('c', 'COMPANY', 'Other Hosting LLC')];
  const matches = findPotentialEntityDuplicates(nodes);
  assert.equal(matches.length, 1);
  assert.deepEqual([matches[0].firstId, matches[0].secondId], ['a', 'b']);
  assert.equal(nodes.length, 3);
});

test('сопоставляет EVM без учёта регистра и сохраняет регистр других адресов', () => {
  const evm = '0xAbCdEf0000000000000000000000000000000000';
  const caseSensitive = 'AbCdEf123456789';
  const nodes = [node('a', 'DOMAIN', 'example.com', [result({ evm: evm.toLowerCase(), other: caseSensitive.toLowerCase() })]), node('b', 'CRYPTO_WALLET', evm), node('c', 'CRYPTO_WALLET', caseSensitive)];
  assert.deepEqual(suggestBoardLinks(nodes, []).map((item) => item.target), ['b']);
});

test('общий публичный индикатор предлагает связь с двумя источниками, но не создаёт её', () => {
  const first = node('a', 'DOMAIN', 'one.example', [result({ ip: '192.0.2.9' })]);
  const second = node('b', 'DOMAIN', 'two.example', [{ ...result({ origin: { ip: '192.0.2.9' } }), provider: 'other' }]);
  const matches = suggestBoardLinks([first, second], []);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].sharedValue, '192.0.2.9');
  assert.equal(matches[0].supportingSource.provider, 'other');
  assert.deepEqual(suggestBoardLinks([first, second], [{ source: 'b', target: 'a', relation: 'existing' }]), []);
});
