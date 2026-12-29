import test from 'node:test';
import assert from 'node:assert/strict';
import { routeBoardEdges } from './board-edge-routing.ts';

function crossesCard(a, b, card) {
  if (a.x === b.x) return a.x > card.x && a.x < card.x + card.w && Math.max(a.y, b.y) > card.y && Math.min(a.y, b.y) < card.y + card.h;
  return a.y > card.y && a.y < card.y + card.h && Math.max(a.x, b.x) > card.x && Math.min(a.x, b.x) < card.x + card.w;
}

test('связь обходит карточки и оставляет подпись на маршруте', () => {
  const cards = {
    a: { id: 'a', x: 0, y: 100, w: 200, h: 80 },
    obstacle: { id: 'obstacle', x: 300, y: 60, w: 170, h: 180 },
    b: { id: 'b', x: 580, y: 100, w: 200, h: 80 },
  };
  const route = routeBoardEdges([{ id: 'ab', source: 'a', target: 'b' }], cards).ab;
  assert.ok(route);
  assert.ok(route.points.length >= 4);
  for (let i = 1; i < route.points.length; i++) {
    assert.ok(!crossesCard(route.points[i - 1], route.points[i], cards.obstacle));
    assert.ok(route.points[i - 1].x === route.points[i].x || route.points[i - 1].y === route.points[i].y);
  }
  assert.match(route.path, /^M .* L /);
  assert.ok(route.points.some((point) => point.y < cards.obstacle.y || point.y > cards.obstacle.y + cards.obstacle.h));
});

test('параллельные связи получают разные точки входа и устойчивые маршруты', () => {
  const cards = { a: { id: 'a', x: 0, y: 0, w: 200, h: 100 }, b: { id: 'b', x: 500, y: 0, w: 200, h: 100 } };
  const edges = [{ id: 'first', source: 'a', target: 'b' }, { id: 'second', source: 'a', target: 'b' }];
  const routes = routeBoardEdges(edges, cards);
  assert.notDeepEqual(routes.first.points[0], routes.second.points[0]);
  assert.notDeepEqual(routes.first.points.at(-1), routes.second.points.at(-1));
  assert.deepEqual(routes, routeBoardEdges([...edges].reverse(), cards));
});

test('выбирает другой край карточки, если ближайший перекрыт', () => {
  const cards = { a: { id: 'a', x: 0, y: 0, w: 200, h: 80 }, b: { id: 'b', x: 400, y: 0, w: 200, h: 80 }, overlap: { id: 'overlap', x: 200, y: -30, w: 100, h: 140 } };
  const route = routeBoardEdges([{ id: 'ab', source: 'a', target: 'b' }], cards).ab;
  assert.ok(route);
  for (let i = 1; i < route.points.length; i++) assert.ok(!crossesCard(route.points[i - 1], route.points[i], cards.overlap));
});

test('каскадное дерево соединяет правый край корня с левым краем высокого столбца детей', () => {
  const cards = {
    root: { id: 'root', x: 80, y: 400, w: 244, h: 72 },
    topChild: { id: 'topChild', x: 472, y: 40, w: 244, h: 72 },
  };
  const route = routeBoardEdges([{ id: 'r1', source: 'root', target: 'topChild' }], cards, 'horizontal').r1;
  assert.ok(route);
  assert.equal(route.points[0].x, cards.root.x + cards.root.w + 3);
  assert.equal(route.points.at(-1).x, cards.topChild.x - 3);
});

test('вертикальное дерево соединяет нижний край корня с верхним краем широкого ряда детей', () => {
  const cards = {
    root: { id: 'root', x: 500, y: 80, w: 244, h: 72 },
    farChild: { id: 'farChild', x: 1100, y: 280, w: 244, h: 72 },
  };
  const route = routeBoardEdges([{ id: 'v1', source: 'root', target: 'farChild' }], cards, 'vertical').v1;
  assert.ok(route);
  assert.equal(route.points[0].y, cards.root.y + cards.root.h + 3);
  assert.equal(route.points.at(-1).y, cards.farChild.y - 3);
});
