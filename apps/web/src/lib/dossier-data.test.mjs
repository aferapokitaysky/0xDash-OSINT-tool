import assert from 'node:assert/strict';
import test from 'node:test';
import { extractBoardConnections, extractDossierProfiles, extractWalletAssets } from '../app/entities/[id]/dossier-data.ts';

test('profiles retain the newest source, keep mentions distinct and reject unsafe links', () => {
  const results = [
    { provider: 'old', status: 'OK', fetchedAt: '2025-01-01', data: { github_profiles: [{ url: 'https://example.com/user', username: 'old' }] } },
    { provider: 'people', status: 'OK', fetchedAt: '2026-01-01', data: {
      github_profiles: [{ url: 'https://example.com/user', username: 'new' }, { url: 'javascript:alert(1)', username: 'unsafe' }],
      orcid_profiles: [{ url: 'https://orcid.org/123', name: 'Name', institutions: ['University'] }],
      web_mentions: [{ url: 'https://example.org/article', title: 'Article' }],
    } },
    { provider: 'failed', status: 'ERROR', fetchedAt: '2027-01-01', data: { github_profiles: [{ url: 'https://example.net/' }] } },
  ];
  const profiles = extractDossierProfiles(results);
  assert.equal(profiles.length, 3);
  assert.equal(profiles[0].name, 'new');
  assert.equal(profiles[0].source, 'people');
  assert.equal(profiles[1].description, 'University');
  assert.equal(profiles[2].kind, 'mention');
});

test('malformed, absent and negative matches do not appear as profiles', () => {
  assert.deepEqual(extractDossierProfiles([{ provider: 'x', status: 'OK', fetchedAt: '2026', data: {
    profiles: [null, { url: 'https://example.com', exists: false }, { url: '/relative' }],
  } }]), []);
});

test('board connections include directed manual edges, linked notes and maps without duplicates', () => {
  const graph = {
    nodes: [{ id: 'root', label: 'Root' }, { id: 'other', label: 'Other' }],
    edges: [{ id: 'provider-edge', source: 'other', target: 'root', relation: 'resolves_to', sourceName: 'dns' }],
    manualEdges: [{ id: 'manual-edge', source: 'root', target: 'note', relation: 'note' }],
    notes: [{ id: 'note', title: 'Note', body: 'Evidence', sourceEntityId: 'root', factItems: [{ label: 'Source', value: 'A' }] }],
    maps: [{ id: 'map', label: 'Map', sourceNodeId: 'root', lat: 1, lon: 2 }],
  };
  const connections = extractBoardConnections(graph, 'root');
  assert.equal(connections.length, 3);
  assert.equal(connections[0].direction, 'incoming');
  assert.equal(connections[0].source, 'dns');
  assert.equal(connections[1].detail, 'Evidence\nSource: A');
  assert.equal(connections[2].detail, '1, 2');
  assert.deepEqual(extractBoardConnections(graph, 'missing'), []);
});

test('board connections retain report cards and show unavailable endpoints', () => {
  const graph = {
    nodes: [{ id: 'root', label: 'Root' }, { id: 'child', label: 'Child', results: [{ id: 'r1', provider: 'dns' }] }],
    edges: [],
    manualEdges: [
      { id: 'report', source: 'root', target: 'res-bundle-child', relation: 'linked' },
      { id: 'missing', source: 'root', target: 'not-in-graph' },
    ],
  };
  const connections = extractBoardConnections(graph, 'root');
  assert.equal(connections[0].targetType, 'report');
  assert.equal(connections[0].detail, 'dns');
  assert.equal(connections[1].targetType, 'unknown');
  assert.equal(connections[1].relation, 'linked');
});

test('wallet assets keep provider values and timestamps without guessing token identity', () => {
  const assets = extractWalletAssets([
    { provider: 'crypto-blockchain', status: 'OK', fetchedAt: '2026-01-01', data: { tokens: ['USDT: 12.34', null, ''], eth_erc20_tokens: ['TOKEN: 4'] } },
    { provider: 'other', status: 'OK', fetchedAt: '2026-01-02', data: { tokens: ['Fake: 1'] } },
  ]);
  assert.deepEqual(assets.map((asset) => asset.value), ['USDT: 12.34', 'TOKEN: 4']);
  assert.equal(assets[0].observedAt, '2026-01-01');
});

