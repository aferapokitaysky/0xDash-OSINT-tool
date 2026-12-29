import type { CardGeometry, HandleSide } from './whiteboard-geometry';

type Point = { x: number; y: number };
type Edge = { id: string; source: string; target: string };
type Box = { left: number; right: number; top: number; bottom: number };
type Port = { point: Point; outside: Point };
export type BoardEdgeRoute = { path: string; points: Point[]; label: Point };

const CLEARANCE = 14;
const PORT_LENGTH = 24;
const TURN_COST = 28;

export type BoardEdgeFlow = 'auto' | 'horizontal' | 'vertical';

function sideFor(a: CardGeometry, b: CardGeometry, flow: BoardEdgeFlow = 'auto'): HandleSide {
  const horizRight = b.x >= a.x + a.w + 48;
  const horizLeft = a.x >= b.x + b.w + 48;
  const vertDown = b.y >= a.y + a.h + 48;
  const vertUp = a.y >= b.y + b.h + 48;

  if (flow === 'vertical') {
    if (vertDown) return 'bottom';
    if (vertUp) return 'top';
  }
  if (flow === 'horizontal') {
    if (horizRight) return 'right';
    if (horizLeft) return 'left';
  }
  if (horizRight && !vertDown && !vertUp) return 'right';
  if (horizLeft && !vertDown && !vertUp) return 'left';
  if (vertDown && !horizRight && !horizLeft) return 'bottom';
  if (vertUp && !horizRight && !horizLeft) return 'top';
  if (horizRight) return 'right';
  if (horizLeft) return 'left';

  const dx = b.x + b.w / 2 - a.x - a.w / 2;
  const dy = b.y + b.h / 2 - a.y - a.h / 2;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

function port(card: CardGeometry, side: HandleSide, index: number, count: number): Port {
  const horizontal = side === 'left' || side === 'right';
  const length = horizontal ? card.h : card.w;
  const usable = Math.max(0, length - 24);
  const offset = Math.max(-usable / 2, Math.min(usable / 2, (index - (count - 1) / 2) * 12));
  const point = horizontal
    ? { x: side === 'left' ? card.x - 3 : card.x + card.w + 3, y: card.y + card.h / 2 + offset }
    : { x: card.x + card.w / 2 + offset, y: side === 'top' ? card.y - 3 : card.y + card.h + 3 };
  const outside = { ...point };
  if (side === 'left') outside.x -= PORT_LENGTH;
  if (side === 'right') outside.x += PORT_LENGTH;
  if (side === 'top') outside.y -= PORT_LENGTH;
  if (side === 'bottom') outside.y += PORT_LENGTH;
  return { point, outside };
}

function crossesBox(a: Point, b: Point, box: Box): boolean {
  if (a.x === b.x) return a.x > box.left && a.x < box.right && Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom;
  return a.y > box.top && a.y < box.bottom && Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;
}

function segmentPenalty(a: Point, b: Point, used: Array<[Point, Point]>): number {
  let penalty = 0;
  for (const [c, d] of used) {
    if (a.x === b.x && c.x === d.x && a.x === c.x) {
      penalty += Math.max(0, Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y))) * 1.5;
    } else if (a.y === b.y && c.y === d.y && a.y === c.y) {
      penalty += Math.max(0, Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x))) * 1.5;
    } else if (a.x === b.x && c.y === d.y && a.x > Math.min(c.x, d.x) && a.x < Math.max(c.x, d.x) && c.y > Math.min(a.y, b.y) && c.y < Math.max(a.y, b.y)) penalty += 36;
    else if (a.y === b.y && c.x === d.x && c.x > Math.min(a.x, b.x) && c.x < Math.max(a.x, b.x) && a.y > Math.min(c.y, d.y) && a.y < Math.max(c.y, d.y)) penalty += 36;
  }
  return penalty;
}

class MinHeap {
  private values: Array<{ state: number; score: number }> = [];
  push(value: { state: number; score: number }) {
    const values = this.values;
    values.push(value);
    let index = values.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (values[parent].score <= value.score) break;
      values[index] = values[parent];
      index = parent;
    }
    values[index] = value;
  }
  pop(): { state: number; score: number } | undefined {
    const values = this.values;
    const first = values[0];
    const last = values.pop();
    if (!last || !values.length) return first;
    let index = 0;
    while (index * 2 + 1 < values.length) {
      let child = index * 2 + 1;
      if (child + 1 < values.length && values[child + 1].score < values[child].score) child++;
      if (values[child].score >= last.score) break;
      values[index] = values[child];
      index = child;
    }
    values[index] = last;
    return first;
  }
}

function routeBetween(from: Port, to: Port, boxes: Box[], used: Array<[Point, Point]>): Point[] | null {
  const start = from.outside, end = to.outside;
  const corridor = { left: Math.min(start.x, end.x) - 320, right: Math.max(start.x, end.x) + 320, top: Math.min(start.y, end.y) - 320, bottom: Math.max(start.y, end.y) + 320 };
  const nearby = boxes.filter((box) => box.right >= corridor.left && box.left <= corridor.right && box.bottom >= corridor.top && box.top <= corridor.bottom);
  const nearbySegments = used.filter(([a, b]) => Math.max(a.x, b.x) >= corridor.left && Math.min(a.x, b.x) <= corridor.right && Math.max(a.y, b.y) >= corridor.top && Math.min(a.y, b.y) <= corridor.bottom).slice(-8);
  const xLanes = nearbySegments.filter(([a, b]) => a.x === b.x).flatMap(([a]) => [a.x - 18, a.x + 18]);
  const yLanes = nearbySegments.filter(([a, b]) => a.y === b.y).flatMap(([a]) => [a.y - 18, a.y + 18]);
  const xs = Array.from(new Set([start.x, end.x, ...nearby.flatMap((box) => [box.left, box.right]), ...xLanes])).sort((a, b) => a - b);
  const ys = Array.from(new Set([start.y, end.y, ...nearby.flatMap((box) => [box.top, box.bottom]), ...yLanes])).sort((a, b) => a - b);
  const width = xs.length;
  const encode = (x: number, y: number, direction: number) => (y * width + x) * 3 + direction;
  const startX = xs.indexOf(start.x), startY = ys.indexOf(start.y), endX = xs.indexOf(end.x), endY = ys.indexOf(end.y);
  const initial = encode(startX, startY, 0);
  const distance = new Map<number, number>([[initial, 0]]);
  const previous = new Map<number, number>();
  const heap = new MinHeap();
  heap.push({ state: initial, score: Math.abs(start.x - end.x) + Math.abs(start.y - end.y) });
  let destination: number | undefined;
  while (true) {
    const current = heap.pop();
    if (!current) break;
    const direction = current.state % 3;
    const cell = Math.floor(current.state / 3);
    const x = cell % width, y = Math.floor(cell / width);
    const currentDistance = distance.get(current.state)!;
    const heuristic = Math.abs(xs[x] - end.x) + Math.abs(ys[y] - end.y);
    if (current.score > currentDistance + heuristic + 0.001) continue;
    if (x === endX && y === endY) { destination = current.state; break; }
    for (const [nextX, nextY, nextDirection] of [[x - 1, y, 1], [x + 1, y, 1], [x, y - 1, 2], [x, y + 1, 2]]) {
      if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= ys.length) continue;
      const a = { x: xs[x], y: ys[y] }, b = { x: xs[nextX], y: ys[nextY] };
      if (current.state === initial && (b.x - a.x) * (start.x - from.point.x) + (b.y - a.y) * (start.y - from.point.y) < 0) continue;
      if (nextX === endX && nextY === endY && (b.x - a.x) * (to.point.x - end.x) + (b.y - a.y) * (to.point.y - end.y) < 0) continue;
      if (boxes.some((box) => crossesBox(a, b, box))) continue;
      const nextState = encode(nextX, nextY, nextDirection);
      const cost = currentDistance + Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (direction && direction !== nextDirection ? TURN_COST : 0) + segmentPenalty(a, b, used);
      if (cost >= (distance.get(nextState) ?? Infinity)) continue;
      distance.set(nextState, cost);
      previous.set(nextState, current.state);
      heap.push({ state: nextState, score: cost + Math.abs(b.x - end.x) + Math.abs(b.y - end.y) });
    }
  }
  if (destination === undefined) return null;
  const points: Point[] = [];
  for (let state: number | undefined = destination; state !== undefined; state = previous.get(state)) {
    const cell = Math.floor(state / 3);
    points.push({ x: xs[cell % width], y: ys[Math.floor(cell / width)] });
  }
  return points.reverse();
}

function simplify(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (last && last.x === point.x && last.y === point.y) continue;
    const before = result[result.length - 2];
    if (before && ((before.x === last.x && last.x === point.x && (last.y - before.y) * (point.y - last.y) >= 0) || (before.y === last.y && last.y === point.y && (last.x - before.x) * (point.x - last.x) >= 0))) result.pop();
    result.push(point);
  }
  return result;
}

function makePath(points: Point[]): string {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const before = Math.abs(b.x - a.x) + Math.abs(b.y - a.y), after = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
    const radius = Math.min(8, before / 2, after / 2);
    const p = { x: b.x + (a.x - b.x) * radius / before, y: b.y + (a.y - b.y) * radius / before };
    const q = { x: b.x + (c.x - b.x) * radius / after, y: b.y + (c.y - b.y) * radius / after };
    path += ` L ${p.x} ${p.y} Q ${b.x} ${b.y} ${q.x} ${q.y}`;
  }
  const last = points[points.length - 1];
  return `${path} L ${last.x} ${last.y}`;
}

/** Маршруты проходят вокруг карточек; соседние связи получают отдельные точки входа. */
export function routeBoardEdges(
  edges: Edge[],
  geometries: Record<string, CardGeometry>,
  flow: BoardEdgeFlow = 'auto',
): Record<string, BoardEdgeRoute> {
  const valid = edges.filter((edge) => geometries[edge.source] && geometries[edge.target] && edge.source !== edge.target);
  const slots = new Map<string, string[]>();
  for (const edge of valid) {
    for (const [from, to, suffix] of [[edge.source, edge.target, 's'], [edge.target, edge.source, 't']] as const) {
      const key = `${from}:${sideFor(geometries[from], geometries[to], flow)}`;
      slots.set(key, [...(slots.get(key) ?? []), `${edge.id}:${suffix}`]);
    }
  }
  slots.forEach((ids) => ids.sort());
  const cardBoxes = Object.values(geometries).map((card) => ({ id: card.id, left: card.x - CLEARANCE, right: card.x + card.w + CLEARANCE, top: card.y - CLEARANCE, bottom: card.y + card.h + CLEARANCE }));
  const boxes: Box[] = cardBoxes;
  const used: Array<[Point, Point]> = [];
  const routes: Record<string, BoardEdgeRoute> = {};
  for (const edge of valid.slice().sort((a, b) => a.id.localeCompare(b.id))) {
    const source = geometries[edge.source], target = geometries[edge.target];
    const sourceSide = sideFor(source, target, flow), targetSide = sideFor(target, source, flow);
    const sourceSlots = slots.get(`${edge.source}:${sourceSide}`)!, targetSlots = slots.get(`${edge.target}:${targetSide}`)!;
    let from = port(source, sourceSide, sourceSlots.indexOf(`${edge.id}:s`), sourceSlots.length);
    let to = port(target, targetSide, targetSlots.indexOf(`${edge.id}:t`), targetSlots.length);
    const canLeave = (candidate: Port, id: string) => !cardBoxes.some((box) => box.id !== id && crossesBox(candidate.point, candidate.outside, box));
    let middle = canLeave(from, source.id) && canLeave(to, target.id) ? routeBetween(from, to, boxes, used) : null;
    if (!middle) {
      const sides: HandleSide[] = ['left', 'right', 'top', 'bottom'];
      const sourcePorts = [sourceSide, ...sides.filter((side) => side !== sourceSide)].map((side) => port(source, side, 0, 1));
      const targetPorts = [targetSide, ...sides.filter((side) => side !== targetSide)].map((side) => port(target, side, 0, 1));
      for (const sourcePort of sourcePorts) {
        if (!canLeave(sourcePort, source.id)) continue;
        for (const targetPort of targetPorts) {
          if (!canLeave(targetPort, target.id)) continue;
          const candidate = routeBetween(sourcePort, targetPort, boxes, used);
          if (candidate) { from = sourcePort; to = targetPort; middle = candidate; break; }
        }
        if (middle) break;
      }
    }
    if (!middle) continue;
    const points = simplify([from.point, ...middle, to.point]);
    let longest = 0, label = points[0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      used.push([a, b]);
      if (length > longest) { longest = length; label = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    }
    routes[edge.id] = { points, path: makePath(points), label };
  }
  return routes;
}
