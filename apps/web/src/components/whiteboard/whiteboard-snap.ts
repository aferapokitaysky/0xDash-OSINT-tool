export interface SnapRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MovingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  /** Coordinate along the snapped axis (X for vertical line, Y for horizontal line) */
  coord: number;
  /** Visual start coordinate along the orthogonal axis */
  start: number;
  /** Visual end coordinate along the orthogonal axis */
  end: number;
  kind: 'center' | 'edge';
  /** Optional uppercase label such as 'CENTER Y' or 'CENTER X' */
  label?: string;
}

export interface SpacingGuide {
  axis: 'x' | 'y';
  /** Start of the gap (X1 for horizontal gap, Y1 for vertical gap) */
  from: number;
  /** End of the gap (X2 for horizontal gap, Y2 for vertical gap) */
  to: number;
  /** Cross-axis coordinate where the dimension bar is drawn */
  cross: number;
  /** Exact rounded gap distance in canvas pixels */
  distance: number;
}

export interface SmartSnapResult {
  dx: number;
  dy: number;
  snappedX: boolean;
  snappedY: boolean;
  guides: AlignmentGuide[];
  spacingGuides: SpacingGuide[];
}

export type AlignMode =
  | 'left'
  | 'center-x'
  | 'right'
  | 'top'
  | 'center-y'
  | 'bottom'
  | 'distribute-x'
  | 'distribute-y';

interface AxisAlignCandidate {
  delta: number;
  absDist: number;
  coord: number;
  kind: 'center' | 'edge';
  other: SnapRect;
  /** Slight tie-break bonus (0 for center, 0.35 for edge) so center wins ties cleanly */
  priorityBias: number;
}

interface AxisSpacingCandidate {
  delta: number;
  absDist: number;
  gap: number;
  segments: Array<{ from: number; to: number; cross: number }>;
}

const GUIDE_OVERHANG = 22;
const MAX_CANDIDATE_RADIUS = 2600;
const MIN_EQUAL_GAP = 8;

function bandsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number, slack = 48): boolean {
  return Math.max(aStart, bStart) <= Math.min(aEnd, bEnd) + slack;
}

/**
 * Computes Figma-style magnetic alignment (Center X/Y + Left/Right/Top/Bottom edges)
 * and equal-spacing distribution guides (A -gap- [M] -gap- B, A -gap- B -gap- [M], [M] -gap- A -gap- B)
 * for a dragged card or multi-card selection bounding box.
 */
export function computeSmartSnap(
  moving: MovingBox,
  staticRects: SnapRect[],
  threshold = 7,
): SmartSnapResult {
  if (staticRects.length === 0 || threshold <= 0) {
    return { dx: 0, dy: 0, snappedX: false, snappedY: false, guides: [], spacingGuides: [] };
  }

  const mCx = moving.x + moving.w / 2;
  const mCy = moving.y + moving.h / 2;
  const mLeft = moving.x;
  const mRight = moving.x + moving.w;
  const mTop = moving.y;
  const mBottom = moving.y + moving.h;

  // Filter nearby rects for O(1)-feel speed even on huge boards
  const nearby = staticRects.filter((r) => {
    const rCx = r.x + r.w / 2;
    const rCy = r.y + r.h / 2;
    return Math.abs(rCx - mCx) <= MAX_CANDIDATE_RADIUS && Math.abs(rCy - mCy) <= MAX_CANDIDATE_RADIUS;
  });

  if (nearby.length === 0) {
    return { dx: 0, dy: 0, snappedX: false, snappedY: false, guides: [], spacingGuides: [] };
  }

  // 1. Collect vertical alignment candidates (snapping X) & horizontal alignment candidates (snapping Y)
  const xAlignCandidates: AxisAlignCandidate[] = [];
  const yAlignCandidates: AxisAlignCandidate[] = [];

  for (const r of nearby) {
    const rLeft = r.x;
    const rRight = r.x + r.w;
    const rCx = r.x + r.w / 2;
    const rTop = r.y;
    const rBottom = r.y + r.h;
    const rCy = r.y + r.h / 2;

    const xChecks: Array<[number, number, 'center' | 'edge']> = [
      [rCx - mCx, rCx, 'center'],
      [rLeft - mLeft, rLeft, 'edge'],
      [rRight - mRight, rRight, 'edge'],
      [rRight - mLeft, rRight, 'edge'],
      [rLeft - mRight, rLeft, 'edge'],
    ];
    for (const [delta, coord, kind] of xChecks) {
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        xAlignCandidates.push({
          delta,
          absDist,
          coord,
          kind,
          other: r,
          priorityBias: kind === 'center' ? 0 : 0.35,
        });
      }
    }

    const yChecks: Array<[number, number, 'center' | 'edge']> = [
      [rCy - mCy, rCy, 'center'],
      [rTop - mTop, rTop, 'edge'],
      [rBottom - mBottom, rBottom, 'edge'],
      [rBottom - mTop, rBottom, 'edge'],
      [rTop - mBottom, rTop, 'edge'],
    ];
    for (const [delta, coord, kind] of yChecks) {
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        yAlignCandidates.push({
          delta,
          absDist,
          coord,
          kind,
          other: r,
          priorityBias: kind === 'center' ? 0 : 0.35,
        });
      }
    }
  }

  // 2. Collect horizontal equal-spacing candidates (snapping X)
  const xSpacingCandidates: AxisSpacingCandidate[] = [];
  const rowPeers = nearby
    .filter((r) => bandsOverlap(mTop, mBottom, r.y, r.y + r.h))
    .sort((a, b) => a.x - b.x);

  const leftPeers = rowPeers.filter((r) => r.x + r.w <= mLeft + threshold);
  const rightPeers = rowPeers.filter((r) => r.x >= mRight - threshold);

  // Case A: Moving box sits centered between nearest left peer L and nearest right peer R
  const nearestLeft = leftPeers.length > 0 ? leftPeers[leftPeers.length - 1] : null;
  const nearestRight = rightPeers.length > 0 ? rightPeers[0] : null;
  if (nearestLeft && nearestRight) {
    const lRight = nearestLeft.x + nearestLeft.w;
    const rLeft = nearestRight.x;
    const totalSpace = rLeft - lRight - moving.w;
    const gap = totalSpace / 2;
    if (gap >= MIN_EQUAL_GAP) {
      const idealX = lRight + gap;
      const delta = idealX - moving.x;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCy;
        xSpacingCandidates.push({
          delta,
          absDist,
          gap,
          segments: [
            { from: lRight, to: idealX, cross },
            { from: idealX + moving.w, to: rLeft, cross },
          ],
        });
      }
    }
  }

  // Case B: Moving box sits to the right of pair (A, B) with equal gap: A -gap- B -gap- [M]
  if (leftPeers.length >= 2) {
    for (let i = leftPeers.length - 2; i >= Math.max(0, leftPeers.length - 5); i--) {
      const a = leftPeers[i];
      const b = leftPeers[i + 1];
      const refGap = b.x - (a.x + a.w);
      if (refGap < MIN_EQUAL_GAP) continue;
      const idealX = b.x + b.w + refGap;
      const delta = idealX - moving.x;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCy;
        xSpacingCandidates.push({
          delta,
          absDist,
          gap: refGap,
          segments: [
            { from: a.x + a.w, to: b.x, cross: (a.y + a.h / 2 + b.y + b.h / 2) / 2 },
            { from: b.x + b.w, to: idealX, cross },
          ],
        });
      }
    }
  }

  // Case C: Moving box sits to the left of pair (A, B) with equal gap: [M] -gap- A -gap- B
  if (rightPeers.length >= 2) {
    for (let i = 0; i < Math.min(rightPeers.length - 1, 4); i++) {
      const a = rightPeers[i];
      const b = rightPeers[i + 1];
      const refGap = b.x - (a.x + a.w);
      if (refGap < MIN_EQUAL_GAP) continue;
      const idealX = a.x - refGap - moving.w;
      const delta = idealX - moving.x;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCy;
        xSpacingCandidates.push({
          delta,
          absDist,
          gap: refGap,
          segments: [
            { from: idealX + moving.w, to: a.x, cross },
            { from: a.x + a.w, to: b.x, cross: (a.y + a.h / 2 + b.y + b.h / 2) / 2 },
          ],
        });
      }
    }
  }

  // 3. Collect vertical equal-spacing candidates (snapping Y)
  const ySpacingCandidates: AxisSpacingCandidate[] = [];
  const colPeers = nearby
    .filter((r) => bandsOverlap(mLeft, mRight, r.x, r.x + r.w))
    .sort((a, b) => a.y - b.y);

  const topPeers = colPeers.filter((r) => r.y + r.h <= mTop + threshold);
  const bottomPeers = colPeers.filter((r) => r.y >= mBottom - threshold);

  // Case A: Moving box centered between nearest top peer T and nearest bottom peer B
  const nearestTop = topPeers.length > 0 ? topPeers[topPeers.length - 1] : null;
  const nearestBottom = bottomPeers.length > 0 ? bottomPeers[0] : null;
  if (nearestTop && nearestBottom) {
    const tBottom = nearestTop.y + nearestTop.h;
    const bTop = nearestBottom.y;
    const totalSpace = bTop - tBottom - moving.h;
    const gap = totalSpace / 2;
    if (gap >= MIN_EQUAL_GAP) {
      const idealY = tBottom + gap;
      const delta = idealY - moving.y;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCx;
        ySpacingCandidates.push({
          delta,
          absDist,
          gap,
          segments: [
            { from: tBottom, to: idealY, cross },
            { from: idealY + moving.h, to: bTop, cross },
          ],
        });
      }
    }
  }

  // Case B: Moving box sits below pair (A, B): A -gap- B -gap- [M]
  if (topPeers.length >= 2) {
    for (let i = topPeers.length - 2; i >= Math.max(0, topPeers.length - 5); i--) {
      const a = topPeers[i];
      const b = topPeers[i + 1];
      const refGap = b.y - (a.y + a.h);
      if (refGap < MIN_EQUAL_GAP) continue;
      const idealY = b.y + b.h + refGap;
      const delta = idealY - moving.y;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCx;
        ySpacingCandidates.push({
          delta,
          absDist,
          gap: refGap,
          segments: [
            { from: a.y + a.h, to: b.y, cross: (a.x + a.w / 2 + b.x + b.w / 2) / 2 },
            { from: b.y + b.h, to: idealY, cross },
          ],
        });
      }
    }
  }

  // Case C: Moving box sits above pair (A, B): [M] -gap- A -gap- B
  if (bottomPeers.length >= 2) {
    for (let i = 0; i < Math.min(bottomPeers.length - 1, 4); i++) {
      const a = bottomPeers[i];
      const b = bottomPeers[i + 1];
      const refGap = b.y - (a.y + a.h);
      if (refGap < MIN_EQUAL_GAP) continue;
      const idealY = a.y - refGap - moving.h;
      const delta = idealY - moving.y;
      const absDist = Math.abs(delta);
      if (absDist <= threshold) {
        const cross = mCx;
        ySpacingCandidates.push({
          delta,
          absDist,
          gap: refGap,
          segments: [
            { from: idealY + moving.h, to: a.y, cross },
            { from: a.y + a.h, to: b.y, cross: (a.x + a.w / 2 + b.x + b.w / 2) / 2 },
          ],
        });
      }
    }
  }

  // 4. Resolve best delta per axis (alignment vs equal spacing)
  const pickBestAlign = (cands: AxisAlignCandidate[]) => {
    if (cands.length === 0) return null;
    return cands.reduce((best, cur) =>
      cur.absDist + cur.priorityBias < best.absDist + best.priorityBias ? cur : best,
    );
  };
  const pickBestSpacing = (cands: AxisSpacingCandidate[]) => {
    if (cands.length === 0) return null;
    return cands.reduce((best, cur) => (cur.absDist < best.absDist ? cur : best));
  };

  const bestXAlign = pickBestAlign(xAlignCandidates);
  const bestXSpace = pickBestSpacing(xSpacingCandidates);
  const bestYAlign = pickBestAlign(yAlignCandidates);
  const bestYSpace = pickBestSpacing(ySpacingCandidates);

  let dx = 0;
  let snappedX = false;
  if (bestXAlign && bestXSpace) {
    if (bestXSpace.absDist + 0.5 < bestXAlign.absDist) {
      dx = bestXSpace.delta;
    } else {
      dx = bestXAlign.delta;
    }
    snappedX = true;
  } else if (bestXAlign) {
    dx = bestXAlign.delta;
    snappedX = true;
  } else if (bestXSpace) {
    dx = bestXSpace.delta;
    snappedX = true;
  }

  let dy = 0;
  let snappedY = false;
  if (bestYAlign && bestYSpace) {
    if (bestYSpace.absDist + 0.5 < bestYAlign.absDist) {
      dy = bestYSpace.delta;
    } else {
      dy = bestYAlign.delta;
    }
    snappedY = true;
  } else if (bestYAlign) {
    dy = bestYAlign.delta;
    snappedY = true;
  } else if (bestYSpace) {
    dy = bestYSpace.delta;
    snappedY = true;
  }

  const finalLeft = moving.x + dx;
  const finalRight = finalLeft + moving.w;
  const finalTop = moving.y + dy;
  const finalBottom = finalTop + moving.h;
  const finalCx = finalLeft + moving.w / 2;
  const finalCy = finalTop + moving.h / 2;

  // 5. Build clean merged visual guides for all matches agreeing with the chosen (dx, dy)
  const guides: AlignmentGuide[] = [];
  const spacingGuides: SpacingGuide[] = [];

  if (snappedX) {
    const matchingX = xAlignCandidates.filter((c) => Math.abs(c.delta - dx) <= 0.75);
    const byLine = new Map<string, AlignmentGuide>();
    for (const c of matchingX) {
      const key = `${c.kind}:${Math.round(c.coord * 2) / 2}`;
      const minY = Math.min(finalTop, c.other.y) - GUIDE_OVERHANG;
      const maxY = Math.max(finalBottom, c.other.y + c.other.h) + GUIDE_OVERHANG;
      const existing = byLine.get(key);
      if (existing) {
        existing.start = Math.min(existing.start, minY);
        existing.end = Math.max(existing.end, maxY);
      } else {
        byLine.set(key, {
          axis: 'x',
          coord: c.coord,
          start: minY,
          end: maxY,
          kind: c.kind,
          label: c.kind === 'center' ? 'CENTER X' : undefined,
        });
      }
    }
    // Keep at most 1 center guide or 1 edge guide per axis to stay visually clean
    const xList = Array.from(byLine.values()).sort((a, b) => (a.kind === 'center' ? -1 : 1) - (b.kind === 'center' ? -1 : 1));
    if (xList.length > 0) guides.push(xList[0]);

    if (bestXSpace && Math.abs(bestXSpace.delta - dx) <= 1.0) {
      const roundedGap = Math.round(bestXSpace.gap);
      for (const seg of bestXSpace.segments) {
        spacingGuides.push({
          axis: 'x',
          from: seg.from,
          to: seg.to,
          cross: seg.cross,
          distance: roundedGap,
        });
      }
    }
  }

  if (snappedY) {
    const matchingY = yAlignCandidates.filter((c) => Math.abs(c.delta - dy) <= 0.75);
    const byLine = new Map<string, AlignmentGuide>();
    for (const c of matchingY) {
      const key = `${c.kind}:${Math.round(c.coord * 2) / 2}`;
      const minX = Math.min(finalLeft, c.other.x) - GUIDE_OVERHANG;
      const maxX = Math.max(finalRight, c.other.x + c.other.w) + GUIDE_OVERHANG;
      const existing = byLine.get(key);
      if (existing) {
        existing.start = Math.min(existing.start, minX);
        existing.end = Math.max(existing.end, maxX);
      } else {
        byLine.set(key, {
          axis: 'y',
          coord: c.coord,
          start: minX,
          end: maxX,
          kind: c.kind,
          label: c.kind === 'center' ? 'CENTER Y' : undefined,
        });
      }
    }
    const yList = Array.from(byLine.values()).sort((a, b) => (a.kind === 'center' ? -1 : 1) - (b.kind === 'center' ? -1 : 1));
    if (yList.length > 0) guides.push(yList[0]);

    if (bestYSpace && Math.abs(bestYSpace.delta - dy) <= 1.0) {
      const roundedGap = Math.round(bestYSpace.gap);
      for (const seg of bestYSpace.segments) {
        spacingGuides.push({
          axis: 'y',
          from: seg.from,
          to: seg.to,
          cross: seg.cross,
          distance: roundedGap,
        });
      }
    }
  }

  return { dx, dy, snappedX, snappedY, guides, spacingGuides };
}

/**
 * Pure Figma-style alignment & equal-distribution calculation for 2+ selected cards.
 */
export function computeAlignOrDistribute(
  rects: SnapRect[],
  mode: AlignMode,
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  if (rects.length < 2) return out;

  if (mode === 'left') {
    const minX = Math.min(...rects.map((r) => r.x));
    for (const r of rects) out[r.id] = { x: minX, y: r.y };
    return out;
  }
  if (mode === 'right') {
    const maxRight = Math.max(...rects.map((r) => r.x + r.w));
    for (const r of rects) out[r.id] = { x: maxRight - r.w, y: r.y };
    return out;
  }
  if (mode === 'center-x') {
    const minX = Math.min(...rects.map((r) => r.x));
    const maxRight = Math.max(...rects.map((r) => r.x + r.w));
    const cx = (minX + maxRight) / 2;
    for (const r of rects) out[r.id] = { x: Math.round(cx - r.w / 2), y: r.y };
    return out;
  }
  if (mode === 'top') {
    const minY = Math.min(...rects.map((r) => r.y));
    for (const r of rects) out[r.id] = { x: r.x, y: minY };
    return out;
  }
  if (mode === 'bottom') {
    const maxBottom = Math.max(...rects.map((r) => r.y + r.h));
    for (const r of rects) out[r.id] = { x: r.x, y: maxBottom - r.h };
    return out;
  }
  if (mode === 'center-y') {
    const minY = Math.min(...rects.map((r) => r.y));
    const maxBottom = Math.max(...rects.map((r) => r.y + r.h));
    const cy = (minY + maxBottom) / 2;
    for (const r of rects) out[r.id] = { x: r.x, y: Math.round(cy - r.h / 2) };
    return out;
  }
  if (mode === 'distribute-x') {
    if (rects.length < 3) return out;
    const sorted = [...rects].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const maxRight = Math.max(...sorted.map((r) => r.x + r.w));
    const totalSpan = maxRight - first.x;
    const sumWidths = sorted.reduce((acc, r) => acc + r.w, 0);
    const gap = Math.max(24, (totalSpan - sumWidths) / (sorted.length - 1));
    let cursor = first.x;
    for (const r of sorted) {
      out[r.id] = { x: Math.round(cursor), y: r.y };
      cursor += r.w + gap;
    }
    return out;
  }
  if (mode === 'distribute-y') {
    if (rects.length < 3) return out;
    const sorted = [...rects].sort((a, b) => a.y - b.y);
    const first = sorted[0];
    const maxBottom = Math.max(...sorted.map((r) => r.y + r.h));
    const totalSpan = maxBottom - first.y;
    const sumHeights = sorted.reduce((acc, r) => acc + r.h, 0);
    const gap = Math.max(24, (totalSpan - sumHeights) / (sorted.length - 1));
    let cursor = first.y;
    for (const r of sorted) {
      out[r.id] = { x: r.x, y: Math.round(cursor) };
      cursor += r.h + gap;
    }
    return out;
  }

  return out;
}
