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

test('после обновления источника ключ предложения меняется', () => {
  const nodes = [node('a', 'DOMAIN', 'example.com', [result({ address: '192.0.2.1' })]), node('b', 'IP', '192.0.2.1')];
  const first = suggestBoardLinks(nodes, [])[0].key;
  nodes[0].results[0].fetchedAt = '2026-01-02';
  assert.notEqual(suggestBoardLinks(nodes, [])[0].key, first);
});
