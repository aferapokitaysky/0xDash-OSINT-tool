import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_DIMS, resolvePositionsWithoutOverlap } from './whiteboard-geometry.ts';

function rectOf(id, pos, kind, noteSize) {
  if (noteSize) return { id, x: pos.x, y: pos.y, w: noteSize.w, h: noteSize.h };
  const h = kind === 'CRYPTO_WALLET' || kind === 'HASH' || kind === 'URL' ? 138 : 112;
  return { id, x: pos.x, y: pos.y, w: CARD_DIMS.entity.w, h };
}

function assertNoOverlaps(rects, minGap = 10) {
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const separated =
        a.x + a.w + minGap <= b.x ||
        b.x + b.w + minGap <= a.x ||
        a.y + a.h + minGap <= b.y ||
        b.y + b.h + minGap <= a.y;
      assert.ok(
        separated,
        `Overlap detected between ${a.id} (${a.x},${a.y} ${a.w}x${a.h}) and ${b.id} (${b.x},${b.y} ${b.w}x${b.h})`,
      );
    }
  }
}

test('UTXO incoming transaction (inputs -> tx -> monitored wallet + change output) lays out left-to-right with zero overlap', () => {
  // Deliberately pass nodes in scrambled order (inputs & outputs BEFORE tx) to verify BFS placement
  const nodes = [
    { id: 'in-1', kind: 'CRYPTO_WALLET' },
    { id: 'in-2', kind: 'CRYPTO_WALLET' },
    { id: 'out-change', kind: 'CRYPTO_WALLET' },
    { id: 'tx-1', kind: 'HASH' },
    { id: 'wallet-monitored', kind: 'CRYPTO_WALLET' },
  ];
  const edges = [
    { source: 'in-1', target: 'tx-1' },
    { source: 'in-2', target: 'tx-1' },
    { source: 'tx-1', target: 'wallet-monitored' },
    { source: 'tx-1', target: 'out-change' },
  ];

  const resolved = resolvePositionsWithoutOverlap({
    savedPositions: { 'wallet-monitored': { x: 900, y: 300 } },
    nodes,
    edges,
    resultCards: [],
    allMaps: [],
    notes: [],
    hiddenIds: [],
  });

  // Saved position preserved
  assert.deepEqual(resolved['wallet-monitored'], { x: 900, y: 300 });
  // Transaction placed to the LEFT of monitored wallet (since tx -> wallet-monitored)
  assert.ok(resolved['tx-1'].x < resolved['wallet-monitored'].x, 'tx should be left of monitored wallet');
  // Inputs placed to the LEFT of transaction
  assert.ok(resolved['in-1'].x < resolved['tx-1'].x, 'in-1 should be left of tx');
  assert.ok(resolved['in-2'].x < resolved['tx-1'].x, 'in-2 should be left of tx');
  // Output placed to the RIGHT of transaction without colliding with monitored wallet
  assert.ok(resolved['out-change'].x > resolved['tx-1'].x, 'out-change should be right of tx');

  const rects = nodes.map((n) => rectOf(n.id, resolved[n.id], n.kind));
  assertNoOverlaps(rects, 16);
});

test('multi-counterparty crypto trace and tall AI journal note never overlap', () => {
  const nodes = [
    { id: 'root-wallet', kind: 'CRYPTO_WALLET' },
    ...Array.from({ length: 10 }, (_, i) => ({ id: `cp-${i + 1}`, kind: 'CRYPTO_WALLET' })),
  ];
  const edges = Array.from({ length: 10 }, (_, i) => ({
    source: 'root-wallet',
    target: `cp-${i + 1}`,
  }));
  const notes = [
    { id: 'note-ai', x: 420, y: 120, w: 580, h: 420, kind: 'ai-report', body: 'AI report' },
  ];

  const resolved = resolvePositionsWithoutOverlap({
    savedPositions: {
      'root-wallet': { x: 100, y: 120 },
    },
    nodes,
    edges,
    resultCards: [],
    allMaps: [],
    notes,
    hiddenIds: [],
  });

  const rects = [
    ...nodes.map((n) => rectOf(n.id, resolved[n.id], n.kind)),
    rectOf('note-ai', resolved['note-ai'], 'NOTE', { w: 580, h: 420 }),
  ];
  assertNoOverlaps(rects, 16);
});

test('sibling children fan out symmetrically around parent center with generous Bezier gutter', () => {
  const nodes = [
    { id: 'parent', kind: 'DOMAIN' },
    { id: 'c1', kind: 'IP' },
    { id: 'c2', kind: 'IP' },
    { id: 'c3', kind: 'IP' },
  ];
  const edges = [
    { source: 'parent', target: 'c1' },
    { source: 'parent', target: 'c2' },
    { source: 'parent', target: 'c3' },
  ];

  const resolved = resolvePositionsWithoutOverlap({
    savedPositions: { parent: { x: 200, y: 400 } },
    nodes,
    edges,
    resultCards: [],
    allMaps: [],
    notes: [],
    hiddenIds: [],
  });

  // Generous Bezier horizontal gutter (>= 140px)
  const gutter = resolved.c1.x - (resolved.parent.x + CARD_DIMS.entity.w);
  assert.ok(gutter >= 140, `Expected Bezier gutter >= 140px, got ${gutter}`);

  // Symmetric vertical centering around parent (c1 above parent, c2 aligned with parent, c3 below parent)
  assert.ok(resolved.c1.y < resolved.parent.y, 'Top child should fan above parent');
  assert.equal(resolved.c2.y, resolved.parent.y, 'Middle child of 3 should align vertically with parent');
  assert.ok(resolved.c3.y > resolved.parent.y, 'Bottom child should fan below parent');

  const rects = nodes.map((n) => rectOf(n.id, resolved[n.id], n.kind));
  assertNoOverlaps(rects, 16);
});

