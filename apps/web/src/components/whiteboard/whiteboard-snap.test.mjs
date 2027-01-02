import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAlignOrDistribute, computeSmartSnap } from './whiteboard-snap.ts';

test('computeSmartSnap snaps CENTER Y and emits cyan CENTER Y guide', () => {
  const staticRects = [{ id: 'a', x: 500, y: 200, w: 200, h: 100 }];
  // Moving rect centerY = 253 (within 7px of static centerY = 250)
  const res = computeSmartSnap({ x: 100, y: 203, w: 220, h: 100 }, staticRects, 7);
  assert.equal(res.snappedY, true);
  assert.equal(res.dy, -3);
  assert.equal(res.guides.length, 1);
  assert.equal(res.guides[0].axis, 'y');
  assert.equal(res.guides[0].kind, 'center');
  assert.equal(res.guides[0].label, 'CENTER Y');
  assert.equal(res.guides[0].coord, 250);
});

test('computeSmartSnap snaps equal horizontal spacing between two neighbors (186 <-> 186)', () => {
  const left = { id: 'left', x: 0, y: 100, w: 120, h: 80 };
  const right = { id: 'right', x: 732, y: 100, w: 120, h: 80 };
  // Moving card width = 240. Space between left.right (120) and right.left (732) is 612.
  // Equal gap = (612 - 240) / 2 = 186 -> idealX = 120 + 186 = 306.
  const res = computeSmartSnap({ x: 310, y: 102, w: 240, h: 80 }, [left, right], 7);
  assert.equal(res.snappedX, true);
  assert.equal(res.dx, -4);
  assert.equal(res.snappedY, true);
  assert.equal(res.dy, -2);
  assert.equal(res.spacingGuides.length, 2);
  assert.equal(res.spacingGuides[0].distance, 186);
  assert.equal(res.spacingGuides[1].distance, 186);
  assert.equal(res.guides.some((g) => g.label === 'CENTER Y'), true);
});

test('computeSmartSnap snaps edge alignment on X and CENTER Y simultaneously', () => {
  const topLeft = { id: 'tl', x: 100, y: 100, w: 200, h: 80 };
  const below = { id: 'below', x: 420, y: 340, w: 200, h: 80 };
  // Moving card left = 423 (snaps to below.x = 420) and centerY = 143 (snaps to tl centerY = 140)
  const res = computeSmartSnap({ x: 423, y: 103, w: 220, h: 80 }, [topLeft, below], 7);
  assert.equal(res.snappedX, true);
  assert.equal(res.dx, -3);
  assert.equal(res.snappedY, true);
  assert.equal(res.dy, -3);
  const xGuide = res.guides.find((g) => g.axis === 'x');
  const yGuide = res.guides.find((g) => g.axis === 'y');
  assert.equal(xGuide?.kind, 'edge');
  assert.equal(xGuide?.coord, 420);
  assert.equal(yGuide?.kind, 'center');
  assert.equal(yGuide?.label, 'CENTER Y');
});

test('computeSmartSnap matches adjacent pair spacing (A -gap- B -gap- [M])', () => {
  const a = { id: 'a', x: 0, y: 100, w: 100, h: 60 };
  const b = { id: 'b', x: 200, y: 100, w: 100, h: 60 }; // gap = 100
  // Ideal X for M = 300 + 100 = 400
  const res = computeSmartSnap({ x: 404, y: 100, w: 100, h: 60 }, [a, b], 7);
  assert.equal(res.snappedX, true);
  assert.equal(res.dx, -4);
  assert.equal(res.spacingGuides.length, 2);
  assert.equal(res.spacingGuides[0].distance, 100);
  assert.equal(res.spacingGuides[1].distance, 100);
});

test('computeAlignOrDistribute aligns centers and distributes 3 cards evenly', () => {
  const rects = [
    { id: '1', x: 0, y: 50, w: 100, h: 60 },
    { id: '2', x: 180, y: 140, w: 100, h: 60 },
    { id: '3', x: 500, y: 20, w: 100, h: 60 },
  ];
  const cy = computeAlignOrDistribute(rects, 'center-y');
  assert.equal(cy['1'].y, cy['2'].y);
  assert.equal(cy['2'].y, cy['3'].y);

  const distX = computeAlignOrDistribute(rects, 'distribute-x');
  const gap1 = distX['2'].x - (distX['1'].x + 100);
  const gap2 = distX['3'].x - (distX['2'].x + 100);
  assert.equal(gap1, gap2);
  assert.equal(gap1, 150);
});

test('computeSmartSnap preserves distinct cross-axis coordinates for offset equal-spacing peers', () => {
  const a = { id: 'a', x: 0, y: 100, w: 100, h: 60 }; // cy = 130
  const b = { id: 'b', x: 200, y: 100, w: 100, h: 60 }; // cy = 130, gap = 100
  // Moving card is offset vertically by +24px (within slack)
  const res = computeSmartSnap({ x: 403, y: 124, w: 100, h: 60 }, [a, b], 7);
  assert.equal(res.snappedX, true);
  assert.equal(res.spacingGuides.length, 2);
  const abGuide = res.spacingGuides.find((g) => g.from === 100 && g.to === 200);
  assert.ok(abGuide);
  assert.equal(abGuide.cross, 130);
});

test('computeAlignOrDistribute distribute-x handles wide earlier cards exceeding rightmost card edge', () => {
  const rects = [
    { id: '1', x: 0, y: 0, w: 100, h: 60 },
    { id: '2', x: 120, y: 0, w: 500, h: 60 }, // right = 620
    { id: '3', x: 400, y: 0, w: 80, h: 60 },  // right = 480 < 620
  ];
  const distX = computeAlignOrDistribute(rects, 'distribute-x');
  assert.ok(distX['2'].x >= distX['1'].x + 100 + 24);
  assert.ok(distX['3'].x >= distX['2'].x + 500 + 24);
});
