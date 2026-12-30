import test from 'node:test';
import assert from 'node:assert/strict';

// Pure JS re-check of geometry contracts (compiled or imported via tsx/node)
// We test the exact functions by loading compiled TS or testing via node --experimental-strip-types
import {
  CARD_DIMS,
  addUniqueEdge,
  bestAnchors,
  bezierPath,
  buildOsintQueries,
  computeAutoLayout,
  computeCascadeTreeLayout,
  computeClusterLayout,
  computeDegreeCentrality,
  computeRadialLayout,
  computeTidyLayout,
  draftBezierFromHandle,
  edgeExists,
  estimateTravelTimes,
  extractCoords,
  extractIocsFromText,
  findFreeSpot,
  findShortestPath,
  flattenEntries,
  handlePosition,
  haversineKm,
  hitTestCard,
  resolvePositionsWithoutOverlap,
  rectsIntersect,
  strokeToSvgPath,
} from './whiteboard-geometry.ts';

test('handlePosition returns exact border midpoints for all 4 sides', () => {
  const g = { id: 'a', x: 100, y: 200, w: 244, h: 64 };
  assert.deepEqual(handlePosition(g, 'top'), { x: 222, y: 200 });
  assert.deepEqual(handlePosition(g, 'bottom'), { x: 222, y: 264 });
  assert.deepEqual(handlePosition(g, 'left'), { x: 100, y: 232 });
  assert.deepEqual(handlePosition(g, 'right'), { x: 344, y: 232 });
});

test('bestAnchors picks horizontal anchors for side-by-side cards and vertical for stacked cards', () => {
  const left = { id: 'a', x: 0, y: 100, w: 200, h: 60 };
  const right = { id: 'b', x: 400, y: 110, w: 200, h: 60 };
  const horiz = bestAnchors(left, right, 3);
  assert.equal(horiz.axis, 'horizontal');
  assert.equal(horiz.x1, 203);
  assert.equal(horiz.x2, 397);

  const top = { id: 'c', x: 100, y: 0, w: 200, h: 60 };
  const bottom = { id: 'd', x: 110, y: 300, w: 200, h: 60 };
  const vert = bestAnchors(top, bottom, 3);
  assert.equal(vert.axis, 'vertical');
  assert.equal(vert.y1, 63);
  assert.equal(vert.y2, 297);
});

test('bezierPath generates valid cubic Bezier commands for both axes', () => {
  const h = bezierPath(100, 50, 400, 150, 'horizontal');
  assert.match(h, /^M 100 50 C \d+(\.\d+)? 50, \d+(\.\d+)? 150, 400 150$/);

  const v = bezierPath(100, 50, 120, 350, 'vertical');
  assert.match(v, /^M 100 50 C 100 \d+(\.\d+)?, 120 \d+(\.\d+)?, 120 350$/);
});

test('draftBezierFromHandle starts exactly at the dragged handle', () => {
  const g = { id: 'a', x: 10, y: 20, w: 200, h: 60 };
  const path = draftBezierFromHandle(g, 'right', 500, 100);
  assert.ok(path.startsWith('M 210 50 C '));
  assert.ok(path.endsWith(', 500 100'));
});

test('rectsIntersect and hitTestCard work accurately for marquee and drop-to-connect', () => {
  assert.equal(rectsIntersect(0, 0, 100, 100, 50, 50, 150, 150), true);
  assert.equal(rectsIntersect(0, 0, 100, 100, 200, 200, 300, 300), false);

  const geoms = {
    a: { id: 'a', x: 10, y: 10, w: 200, h: 60 },
    b: { id: 'b', x: 300, y: 100, w: 200, h: 60 },
  };
  assert.equal(hitTestCard(geoms, 350, 120, 'a'), 'b');
  assert.equal(hitTestCard(geoms, 50, 30, 'a'), null); // excluded source
  assert.equal(hitTestCard(geoms, 999, 999, 'a'), null);
});

test('addUniqueEdge prevents self-loops and duplicate edges', () => {
  let edges = [];
  edges = addUniqueEdge(edges, 'a', 'a', 'linked');
  assert.equal(edges.length, 0);

  edges = addUniqueEdge(edges, 'a', 'b', 'linked');
  assert.equal(edges.length, 1);
  assert.equal(edgeExists(edges, 'a', 'b'), true);

  edges = addUniqueEdge(edges, 'a', 'b', 'linked');
  assert.equal(edges.length, 1);
});

test('extractCoords detects valid coordinates and rejects 0,0 or invalid data', () => {
  const c = extractCoords({ latitude: 52.52, longitude: 5.71, city: 'Dronten', country: 'Netherlands' });
  assert.deepEqual(c, { lat: 52.52, lon: 5.71, label: 'Dronten, Netherlands' });
  assert.equal(extractCoords({ lat: 0, lon: 0 }), null);
  assert.equal(extractCoords(null), null);
});

test('flattenEntries formats nested provider payloads without crashing', () => {
  const rows = flattenEntries({ ip: '1.1.1.1', ports: [80, 443], nested: { asn: 'AS13335' }, empty: null });
  assert.deepEqual(rows, [
    ['ip', '1.1.1.1'],
    ['ports', '80, 443'],
    ['nested.asn', 'AS13335'],
  ]);
});

test('computeAutoLayout spreads primary entities, results, and related nodes without stacking at 0,0', () => {
  const pos = computeAutoLayout({
    nodes: [
      { id: 'e1', label: 'example.com', kind: 'DOMAIN', results: [{ id: 'r1', provider: 'dns', status: 'OK', durationMs: 10, fetchedAt: '' }] },
      { id: 'e2', label: '93.184.216.34', kind: 'IP' },
    ],
    edges: [{ source: 'e1', target: 'e2', relation: 'resolves_to' }],
    resultCards: [{ id: 'res-r1', entityId: 'e1', result: { id: 'r1', provider: 'dns', status: 'OK', durationMs: 10, fetchedAt: '' } }],
    allMaps: [],
    notes: [{ id: 'n1', title: 'Note', body: 'hi', x: 0, y: 0 }],
    hiddenIds: [],
  });

  assert.ok(pos['res-r1'].y >= Math.max(pos.e1.y, pos.e2.y) + CARD_DIMS.entity.h);
  assert.notDeepEqual(pos.e1, pos.e2);
  assert.ok(pos.n1.y > pos.e1.y);
});

test('strokeToSvgPath converts freehand points to smooth SVG path', () => {
  assert.equal(strokeToSvgPath([]), '');
  assert.ok(strokeToSvgPath([[0, 0], [10, 10], [20, 0]]).startsWith('M 0 0 Q 10 10'));
});

test('buildOsintQueries returns tailored public research links for DOMAIN, IP, and CRYPTO_WALLET', () => {
  const dom = buildOsintQueries('DOMAIN', 'example.com');
  assert.ok(dom.some((q) => q.url.includes('crt.sh')));
  assert.ok(dom.some((q) => q.url.includes('web.archive.org')));

  const ip = buildOsintQueries('IP', '1.1.1.1');
  assert.ok(ip.some((q) => q.url.includes('shodan.io/host/1.1.1.1')));

  const eth = buildOsintQueries('CRYPTO_WALLET', '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe');
  assert.ok(eth.some((q) => q.url.includes('etherscan.io')));
});

test('extractIocsFromText extracts IPs, emails, URLs, domains, hashes, and crypto wallets without duplicates', () => {
  const sample = `
    Incident log: host 92.119.112.22 contacted https://example.com/report and admin@test.org.
    Also saw 92.119.112.22 again, wallet 0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe
    and md5 d41d8cd98f00b204e9800998ecf8427e.
  `;
  const iocs = extractIocsFromText(sample);
  assert.ok(iocs.some((i) => i.kind === 'IP' && i.value === '92.119.112.22'));
  assert.ok(iocs.some((i) => i.kind === 'EMAIL' && i.value === 'admin@test.org'));
  assert.ok(iocs.some((i) => i.kind === 'URL' && i.value === 'https://example.com/report'));
  assert.ok(iocs.some((i) => i.kind === 'CRYPTO_WALLET' && i.value === '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe'));
  assert.ok(iocs.some((i) => i.kind === 'HASH' && i.value === 'd41d8cd98f00b204e9800998ecf8427e'));
  // Deduplicated IP
  assert.equal(iocs.filter((i) => i.kind === 'IP').length, 1);
});

test('findShortestPath finds minimal undirected path and returns null when disconnected', () => {
  const edges = [
    { id: 'e1', source: 'a', target: 'b' },
    { id: 'e2', source: 'b', target: 'c' },
    { id: 'e3', source: 'c', target: 'd' },
    { id: 'e4', source: 'a', target: 'd' },
  ];
  const direct = findShortestPath(edges, 'a', 'd');
  assert.deepEqual(direct, { nodeIds: ['a', 'd'], edgeIds: ['e4'] });

  const twoHop = findShortestPath(edges, 'b', 'd');
  assert.equal(twoHop?.edgeIds.length, 2);
  assert.equal(twoHop?.nodeIds[0], 'b');
  assert.equal(twoHop?.nodeIds[2], 'd');

  const none = findShortestPath(edges, 'a', 'z');
  assert.equal(none, null);
});

test('computeDegreeCentrality identifies top hubs', () => {
  const res = computeDegreeCentrality(
    ['hub', 'n1', 'n2', 'n3', 'leaf'],
    [
      { source: 'hub', target: 'n1' },
      { source: 'hub', target: 'n2' },
      { source: 'hub', target: 'n3' },
      { source: 'n1', target: 'leaf' },
    ],
  );
  assert.equal(res.degrees.hub, 3);
  assert.equal(res.maxDegree, 3);
  assert.equal(res.hubs[0], 'hub');
});

test('computeRadialLayout and computeClusterLayout produce finite non-overlapping coordinates', () => {
  const radial = computeRadialLayout(
    ['a', 'b', 'c', 'd'],
    [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'c' },
      { source: 'c', target: 'd' },
    ],
    'a',
  );
  assert.equal(Object.keys(radial).length, 4);
  assert.notDeepEqual(radial.a, radial.b);
  assert.notDeepEqual(radial.b, radial.c);

  const clustered = computeClusterLayout(['a', 'b', 'c'], [{ id: 'cl1', cardIds: ['a', 'b'] }]);
  assert.equal(clustered.a.x, clustered.b.x);
  assert.notEqual(clustered.a.y, clustered.b.y);
  assert.notEqual(clustered.a.x, clustered.c.x);
});

test('haversineKm and estimateTravelTimes calculate Berlin-London distance accurately', () => {
  const km = haversineKm(52.52, 13.405, 51.5074, -0.1278);
  assert.ok(km > 900 && km < 960, `Expected ~932km, got ${km}`);
  const times = estimateTravelTimes(km);
  assert.ok(times.flightHours > 1.2 && times.flightHours < 2.0);
  assert.ok(times.driveHours > 10 && times.driveHours < 13);
});

test('computeTidyLayout keeps reports and maps below connected entities without overlaps', () => {
  const nodes = [
    { id: 'd1', kind: 'DOMAIN' },
    { id: 'ip1', kind: 'IP' },
    { id: 'ip2', kind: 'IP' },
  ];
  const resultCards = [
    { id: 'r1', entityId: 'd1' },
    { id: 'r2', entityId: 'd1' },
    { id: 'r3', entityId: 'd1' },
    { id: 'r4', entityId: 'd1' },
    { id: 'r5', entityId: 'd1' },
    { id: 'r6', entityId: 'd1' },
    { id: 'r7', entityId: 'ip1' },
    { id: 'r8', entityId: 'ip1' },
  ];
  const allMaps = [
    { id: 'm1', sourceNodeId: 'r1' },
    { id: 'm2', sourceNodeId: 'r7' },
  ];
  const notes = [{ id: 'n1' }, { id: 'n2' }];
  const pos = computeTidyLayout({
    nodes,
    edges: [
      { source: 'd1', target: 'ip1' },
      { source: 'd1', target: 'ip2' },
    ],
    resultCards,
    allMaps,
    notes,
    hiddenIds: [],
  });
  const entityBottom = Math.max(...nodes.map((node) => pos[node.id].y + CARD_DIMS.entity.h));
  for (const card of [...resultCards, ...allMaps]) {
    assert.ok(pos[card.id].y > entityBottom, `${card.id} obstructs the entity graph`);
  }

  // Strict pairwise zero-overlap check across EVERY card using exact CARD_DIMS
  const boxes = [
    ...nodes.map((n) => ({ id: n.id, ...pos[n.id], ...CARD_DIMS.entity })),
    ...resultCards.map((r) => ({ id: r.id, ...pos[r.id], ...CARD_DIMS.result })),
    ...allMaps.map((m) => ({ id: m.id, ...pos[m.id], ...CARD_DIMS.map })),
    ...notes.map((n) => ({ id: n.id, ...pos[n.id], ...CARD_DIMS.note })),
  ];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlaps = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
      assert.equal(overlaps, false, `Overlap detected between ${a.id} (${JSON.stringify(a)}) and ${b.id} (${JSON.stringify(b)})`);
    }
  }
});

test('findFreeSpot and resolvePositionsWithoutOverlap stack newly generated results vertically with zero overlaps', () => {
  const occupied = [
    { x: 80, y: 200, ...CARD_DIMS.entity },
    { x: 440, y: 90, ...CARD_DIMS.result },
  ];
  const free = findFreeSpot({ x: 440, y: 90 }, CARD_DIMS.result.w, CARD_DIMS.result.h, occupied, 40, 4, 'vertical');
  assert.equal(free.x, 440, '2nd result stacks directly in the same vertical column');
  assert.ok(free.y >= 90 + CARD_DIMS.result.h + 40, `Expected vertical spacing >= 40px, got ${JSON.stringify(free)}`);

  const resultCards = [
    { id: 'r1', entityId: 'd1' },
    { id: 'r2', entityId: 'd1' },
    { id: 'r3', entityId: 'd1' },
    { id: 'r4', entityId: 'd1' },
    { id: 'r5', entityId: 'd1' },
    { id: 'r6', entityId: 'd1' },
  ];
  const resolved = resolvePositionsWithoutOverlap({
    savedPositions: { d1: { x: 80, y: 200 }, r1: { x: 440, y: 90 } },
    nodes: [{ id: 'd1', kind: 'IP' }],
    edges: [],
    resultCards,
    allMaps: [{ id: 'm1', sourceNodeId: 'r1' }],
    notes: [],
    hiddenIds: [],
  });
  assert.deepEqual(resolved.d1, { x: 80, y: 200 });
  assert.deepEqual(resolved.r1, { x: 440, y: 90 });
  // r1..r4 stacked cleanly vertically ("друг над другом")
  assert.equal(resolved.r2.x, resolved.r1.x);
  assert.ok(resolved.r2.y >= resolved.r1.y + CARD_DIMS.result.h + 36);
  assert.equal(resolved.r3.x, resolved.r1.x);
  assert.ok(resolved.r3.y >= resolved.r2.y + CARD_DIMS.result.h + 36);
  // r5 wraps cleanly to column 2 with zero overlap
  assert.ok(resolved.r5.x >= resolved.r1.x + CARD_DIMS.result.w + 40);

  // Pairwise zero-overlap verification across all cards
  const allBoxes = [
    { id: 'd1', ...resolved.d1, ...CARD_DIMS.entity },
    ...resultCards.map((r) => ({ id: r.id, ...resolved[r.id], ...CARD_DIMS.result })),
    { id: 'm1', ...resolved.m1, ...CARD_DIMS.map },
  ];
  for (let i = 0; i < allBoxes.length; i++) {
    for (let j = i + 1; j < allBoxes.length; j++) {
      const a = allBoxes[i];
      const b = allBoxes[j];
      const overlaps = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
      assert.equal(overlaps, false, `Overlap detected between ${a.id} and ${b.id}`);
    }
  }
});

test('computeTidyLayout places shared descendants once in cyclic graphs', () => {
  const nodes = ['root', 'left', 'right', 'shared'].map((id) => ({ id, kind: 'DOMAIN' }));
  const positions = computeTidyLayout({
    nodes,
    edges: [
      { source: 'root', target: 'left' },
      { source: 'root', target: 'right' },
      { source: 'left', target: 'shared' },
      { source: 'right', target: 'shared' },
      { source: 'shared', target: 'root' },
    ],
    resultCards: [], allMaps: [], notes: [], hiddenIds: [],
  });
  assert.deepEqual(Object.keys(positions).sort(), nodes.map((node) => node.id).sort());
  for (const [index, a] of nodes.entries()) {
    for (const b of nodes.slice(index + 1)) {
      const first = positions[a.id];
      const second = positions[b.id];
      assert.ok(first.x + CARD_DIMS.entity.w <= second.x || second.x + CARD_DIMS.entity.w <= first.x || first.y + CARD_DIMS.entity.h <= second.y || second.y + CARD_DIMS.entity.h <= first.y, `${a.id} overlaps ${b.id}`);
    }
  }
});

test('расставляет глубокие циклические и отдельные части с результатами и закреплёнными заметками', () => {
  const nodes = Array.from({ length: 18 }, (_, i) => ({ id: `n${i}`, kind: 'DOMAIN' }));
  const edges = Array.from({ length: 13 }, (_, i) => ({ source: `n${i}`, target: `n${i + 1}` }));
  edges.push({ source: 'n13', target: 'n0' }, { source: 'n14', target: 'n15' }, { source: 'n15', target: 'n16' }, { source: 'n16', target: 'n14' });
  const resultCards = nodes.map((node, i) => ({ id: `r${i}`, entityId: node.id }));
  const notes = [{ id: 'note' }];
  const fixedPositions = { note: { x: 80, y: 80 }, n3: { x: 1200, y: 400 } };
  const dimensions = { r0: { w: 330, h: 470 } };
  const positions = computeTidyLayout({ nodes, edges, resultCards, allMaps: [], notes, hiddenIds: [], fixedPositions, dimensions });
  assert.deepEqual(positions.note, fixedPositions.note);
  assert.deepEqual(positions.n3, fixedPositions.n3);
  const boxes = [...nodes.map((node) => ({ id: node.id, ...positions[node.id], ...CARD_DIMS.entity })), ...resultCards.map((card) => ({ id: card.id, ...positions[card.id], ...(dimensions[card.id] ?? CARD_DIMS.result) })), { id: 'note', ...positions.note, ...CARD_DIMS.note }];
  for (let i = 0; i < boxes.length; i++) for (const b of boxes.slice(i + 1)) {
    const a = boxes[i];
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} overlaps ${b.id}`);
  }
});

test('плотное заполнение не возвращает занятую позицию', () => {
  const occupied = Array.from({ length: 16 * 4 }, (_, i) => ({ x: Math.floor(i / 4) * 144, y: (i % 4) * 136, w: 100, h: 100 }));
  const pos = findFreeSpot({ x: 0, y: 0 }, 100, 100, occupied, 36, 4, 'vertical');
  assert.ok(occupied.every((b) => pos.x + 100 <= b.x || b.x + b.w <= pos.x || pos.y + 100 <= b.y || b.y + b.h <= pos.y));
});

test('длинная цепочка размещается компактно в нескольких рядах и столбцах', () => {
  const nodes = Array.from({ length: 24 }, (_, i) => ({ id: `n${String(i).padStart(2, '0')}`, kind: 'DOMAIN' }));
  const edges = nodes.slice(1).map((node, i) => ({ source: nodes[i].id, target: node.id }));
  const positions = computeTidyLayout({ nodes, edges, resultCards: [], allMaps: [], notes: [], hiddenIds: [] });
  const xs = new Set(Object.values(positions).map((position) => position.x));
  const ys = new Set(Object.values(positions).map((position) => position.y));
  assert.ok(xs.size > 1 && ys.size > 1, 'граф не должен превращаться в одну линию');
  const width = Math.max(...xs) - Math.min(...xs) + CARD_DIMS.entity.w;
  const height = Math.max(...ys) - Math.min(...ys) + CARD_DIMS.entity.h;
  assert.ok(width / height < 8 && height / width < 8, `слишком вытянутая область ${width}x${height}`);
});

test('радиальная и групповая раскладки учитывают размеры и все карточки', () => {
  const ids = Array.from({ length: 14 }, (_, i) => `n${i}`);
  const edges = ids.slice(1).map((id) => ({ source: 'n0', target: id }));
  const dimensions = Object.fromEntries(ids.map((id, i) => [id, i % 2 ? { w: 320, h: 292 } : { w: 244, h: 72 }]));
  const layouts = [computeRadialLayout(ids, edges, 'n0', dimensions), computeClusterLayout(ids, [], edges, dimensions)];
  for (const positions of layouts) {
    assert.equal(Object.keys(positions).length, ids.length);
    for (const [i, first] of ids.entries()) for (const second of ids.slice(i + 1)) {
      const a = { ...positions[first], ...dimensions[first] }, b = { ...positions[second], ...dimensions[second] };
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${first} overlaps ${second}`);
    }
  }
});

test('радиальная раскладка не располагает цепочку на одном луче', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const edges = ids.slice(1).map((id, index) => ({ source: ids[index], target: id }));
  const positions = computeRadialLayout(ids, edges, 'a');
  assert.ok(new Set(ids.map((id) => positions[id].x)).size > 2);
  for (const [index, id] of ids.entries()) for (const other of ids.slice(index + 1)) {
    const a = positions[id], b = positions[other];
    assert.ok(a.x + CARD_DIMS.entity.w <= b.x || b.x + CARD_DIMS.entity.w <= a.x || a.y + CARD_DIMS.entity.h <= b.y || b.y + CARD_DIMS.entity.h <= a.y);
  }
});

test('дерево и компактная сетка учитывают высокие INFO-блоки и закреплённые карточки', () => {
  const nodes = [{ id: 'a', kind: 'PHONE' }, { id: 'b', kind: 'PHONE' }];
  const notes = [
    { id: 'info-a', kind: 'info-fact', sourceEntityId: 'a' },
    { id: 'info-b', kind: 'info-fact', sourceEntityId: 'b' },
    { id: 'fixed', kind: 'text-block' },
    { id: 'hidden', kind: 'info-fact', sourceEntityId: 'a' },
  ];
  const dimensions = {
    a: { w: 244, h: 112 }, b: { w: 244, h: 112 },
    'info-a': { w: 256, h: 480 }, 'info-b': { w: 256, h: 320 },
    fixed: { w: 460, h: 350 }, hidden: { w: 256, h: 150 },
  };
  const params = { nodes, edges: [{ source: 'a', target: 'b' }], notes, dimensions,
    resultCards: [], allMaps: [], hiddenIds: ['hidden'], fixedPositions: { fixed: { x: 80, y: 80 } } };
  for (const layout of [computeTidyLayout(params), computeCascadeTreeLayout({ ...params, orientation: 'vertical' }), computeCascadeTreeLayout({ ...params, orientation: 'horizontal' })]) {
    assert.deepEqual(layout.fixed, { x: 80, y: 80 });
    assert.equal(layout.hidden, undefined);
    const ids = ['a', 'b', 'info-a', 'info-b', 'fixed'];
    for (const [index, id] of ids.entries()) for (const other of ids.slice(index + 1)) {
      const a = { ...layout[id], ...dimensions[id] }, b = { ...layout[other], ...dimensions[other] };
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y));
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${id} overlaps ${other}`);
    }
  }
});

test('соседи общего хаба распределяются по нескольким колонкам', () => {
  const nodes = Array.from({ length: 13 }, (_, i) => ({ id: `n${i}`, kind: 'DOMAIN' }));
  const edges = nodes.slice(1).map((node) => ({ source: 'n0', target: node.id }));
  const positions = computeTidyLayout({ nodes, edges, resultCards: [], allMaps: [], notes: [], hiddenIds: [] });
  const children = nodes.slice(1).map((node) => positions[node.id]);
  assert.ok(new Set(children.map((position) => position.x)).size >= 3);
  assert.ok(new Set(children.map((position) => position.y)).size >= 3);
});

test('computeCascadeTreeLayout ставит главный блок слева, детей столбцом справа и внуков ещё правее без наложений', () => {
  const nodes = [
    { id: 'root', kind: 'IP' },
    { id: 'c1', kind: 'DOMAIN' },
    { id: 'c2', kind: 'DOMAIN' },
    { id: 'c3', kind: 'ASN' },
    { id: 'g1', kind: 'EMAIL' },
    { id: 'g2', kind: 'EMAIL' },
    { id: 'g3', kind: 'COMPANY' },
  ];
  const edges = [
    { source: 'root', target: 'c1' },
    { source: 'root', target: 'c2' },
    { source: 'root', target: 'c3' },
    { source: 'c1', target: 'g1' },
    { source: 'c1', target: 'g2' },
    { source: 'c2', target: 'g3' },
  ];
  const pos = computeCascadeTreeLayout({
    nodes,
    edges,
    resultCards: [],
    allMaps: [],
    notes: [],
    hiddenIds: [],
    rootId: 'root',
  });

  // 1. Строгое движение слева направо по глубине
  assert.ok(pos.root.x < pos.c1.x, 'root must be left of children');
  assert.equal(pos.c1.x, pos.c2.x, 'depth-1 children must share exact same column X');
  assert.equal(pos.c2.x, pos.c3.x, 'depth-1 children must share exact same column X');
  assert.ok(pos.c1.x < pos.g1.x, 'depth-2 grandchildren must be right of depth-1');
  assert.equal(pos.g1.x, pos.g2.x, 'depth-2 grandchildren must share exact same column X');
  assert.equal(pos.g2.x, pos.g3.x, 'depth-2 grandchildren must share exact same column X');

  // 2. Главный блок центрирован по вертикали относительно своих детей
  const minChildY = Math.min(pos.c1.y, pos.c2.y, pos.c3.y);
  const maxChildY = Math.max(pos.c1.y, pos.c2.y, pos.c3.y);
  assert.ok(pos.root.y >= minChildY && pos.root.y <= maxChildY, 'root should be vertically centered against its children');

  // 3. Никаких пересечений карточек
  const ids = nodes.map((n) => n.id);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = { ...pos[ids[i]], ...CARD_DIMS.entity };
      const b = { ...pos[ids[j]], ...CARD_DIMS.entity };
      assert.ok(
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
        `${ids[i]} overlaps ${ids[j]}`,
      );
    }
  }
});

test('computeCascadeTreeLayout уважает выбранный rootId и закреплённые карточки', () => {
  const nodes = [
    { id: 'a', kind: 'DOMAIN' },
    { id: 'b', kind: 'IP' },
    { id: 'c', kind: 'ASN' },
  ];
  const edges = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ];
  const pos = computeCascadeTreeLayout({
    nodes,
    edges,
    resultCards: [],
    allMaps: [],
    notes: [{ id: 'note-1' }],
    hiddenIds: [],
    rootId: 'c',
    fixedPositions: { 'note-1': { x: 900, y: 50 } },
  });
  assert.ok(pos.c.x < pos.b.x && pos.b.x < pos.a.x, 'explicit rootId=c should place c -> b -> a left-to-right');
  assert.deepEqual(pos['note-1'], { x: 900, y: 50 });
});

test('computeCascadeTreeLayout в режиме vertical ставит корень сверху, ветки рядами вниз и отчёты сеткой (не в линию)', () => {
  const nodes = [
    { id: 'root', kind: 'IP' },
    { id: 'c1', kind: 'DOMAIN' },
    { id: 'c2', kind: 'DOMAIN' },
    { id: 'c3', kind: 'ASN' },
    { id: 'g1', kind: 'EMAIL' },
  ];
  const edges = [
    { source: 'root', target: 'c1' },
    { source: 'root', target: 'c2' },
    { source: 'root', target: 'c3' },
    { source: 'c1', target: 'g1' },
  ];
  const resultCards = Array.from({ length: 12 }, (_, i) => ({ id: `res-${i}`, entityId: 'root' }));
  const pos = computeCascadeTreeLayout({
    nodes,
    edges,
    resultCards,
    allMaps: [],
    notes: [],
    hiddenIds: [],
    rootId: 'root',
    orientation: 'vertical',
  });

  // Корень сверху, дети на одном Y ниже, внуки ещё ниже
  assert.ok(pos.root.y < pos.c1.y);
  assert.equal(pos.c1.y, pos.c2.y);
  assert.equal(pos.c2.y, pos.c3.y);
  assert.ok(pos.c1.y < pos.g1.y);
  // Корень по центру детей по X
  const minX = Math.min(pos.c1.x, pos.c2.x, pos.c3.x);
  const maxX = Math.max(pos.c1.x, pos.c2.x, pos.c3.x);
  assert.ok(pos.root.x >= minX && pos.root.x <= maxX);
  // 12 отчётов разложены сеткой (несколько строк и несколько колонок), а не в 1 линию
  const resXs = new Set(resultCards.map((r) => pos[r.id].x));
  const resYs = new Set(resultCards.map((r) => pos[r.id].y));
  assert.ok(resXs.size >= 3 && resXs.size <= 6, `expected 3..6 columns, got ${resXs.size}`);
  assert.ok(resYs.size >= 2, `expected multi-row grid, got ${resYs.size} rows`);
});

test('каскад сохраняет направление и группирует INFO-блоки по владельцам', () => {
  const params = {
    nodes: [{ id: 'a', kind: 'PHONE' }, { id: 'b', kind: 'PHONE' }],
    edges: [{ source: 'a', target: 'b' }],
    resultCards: [], allMaps: [], hiddenIds: [],
    notes: [
      { id: 'a-info', kind: 'info-fact', sourceEntityId: 'a' },
      { id: 'a-messenger', kind: 'info-fact', sourceEntityId: 'a' },
      { id: 'b-info', kind: 'info-fact', sourceEntityId: 'b' },
    ],
  };
  const horizontal = computeCascadeTreeLayout({ ...params, orientation: 'horizontal' });
  assert.ok(horizontal['a-info'].x > Math.max(horizontal.a.x, horizontal.b.x));
  assert.equal(horizontal['a-info'].x, horizontal['a-messenger'].x);
  assert.ok(horizontal['b-info'].y > horizontal['a-messenger'].y);
  const vertical = computeCascadeTreeLayout({ ...params, orientation: 'vertical' });
  assert.ok(vertical['a-info'].y > Math.max(vertical.a.y, vertical.b.y));
  assert.ok(vertical['b-info'].x > vertical['a-messenger'].x);
});

test('равнозначные сущности выстраиваются на одном уровне над своими данными', () => {
  const params = {
    nodes: [{ id: 'a', kind: 'PHONE' }, { id: 'b', kind: 'PHONE' }],
    edges: [{ source: 'a', target: 'b' }],
    resultCards: [], allMaps: [], hiddenIds: [],
    notes: [
      { id: 'a1', kind: 'info-fact', sourceEntityId: 'a' },
      { id: 'a2', kind: 'info-fact', sourceEntityId: 'a' },
      { id: 'b1', kind: 'info-fact', sourceEntityId: 'b' },
      { id: 'b2', kind: 'info-fact', sourceEntityId: 'b' },
    ],
    dimensions: Object.fromEntries(['a','b'].map((id) => [id, { w: 200, h: 100 }]).concat(['a1','a2','b1','b2'].map((id) => [id, { w: 240, h: 180 }]))),
  };
  const down = computeCascadeTreeLayout({ ...params, orientation: 'vertical' });
  assert.equal(down.a.y, down.b.y);
  assert.equal(down.a.x + 100, (down.a1.x + down.a2.x + 240) / 2);
  assert.equal(down.b.x + 100, (down.b1.x + down.b2.x + 240) / 2);
  const right = computeCascadeTreeLayout({ ...params, orientation: 'horizontal' });
  assert.equal(right.a.x, right.b.x);
  assert.ok(right.a1.x > right.a.x);
});
