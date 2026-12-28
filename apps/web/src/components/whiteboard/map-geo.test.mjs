import test from 'node:test';
import assert from 'node:assert/strict';
import { googleMapsUrl, isValidGeoPoint, mapBounds, mapCoordinates, MAX_MERCATOR_LATITUDE } from './map-geo.ts';

test('ссылка Google Maps сохраняет точные координаты и обязательный параметр api', () => {
  const url = new URL(googleMapsUrl({ lat: 41.2232781, lon: -111.9738294 }));
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('query'), '41.2232781,-111.9738294');
});

test('проверяет координаты и ограничивает широту проекции, не изменяя исходные данные', () => {
  assert.equal(isValidGeoPoint({ lat: 90, lon: -180 }), true);
  assert.equal(isValidGeoPoint({ lat: 91, lon: 0 }), false);
  assert.equal(isValidGeoPoint({ lat: NaN, lon: 0 }), false);
  assert.deepEqual(mapCoordinates({ lat: 90, lon: 180 }), [180, MAX_MERCATOR_LATITUDE]);
});

test('границы точек учитывают кратчайший путь через линию перемены дат', () => {
  const points = [{ id: 'a', label: 'a', lat: 10, lon: 179 }, { id: 'b', label: 'b', lat: 20, lon: -179 }];
  const bounds = mapBounds(points);
  assert.ok(bounds);
  assert.equal(bounds[1][0] - bounds[0][0], 2);
  assert.deepEqual([bounds[0][1], bounds[1][1]], [10, 20]);
  assert.equal(mapBounds([]), null);
});
