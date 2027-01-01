import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import manifest from '../app/manifest.ts';

const publicAsset = (path) => new URL(`../../public/${path}`, import.meta.url);

test('manifest icons have the declared PNG dimensions', async () => {
  const config = manifest();
  for (const icon of config.icons) {
    const file = await readFile(publicAsset(icon.src.slice(1)));
    assert.deepEqual(file.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const [width, height] = icon.sizes.split('x').map(Number);
    assert.equal(file.readUInt32BE(16), width);
    assert.equal(file.readUInt32BE(20), height);
  }
});

test('favicon contains small and high-resolution variants', async () => {
  const file = await readFile(new URL('../app/favicon.ico', import.meta.url));
  assert.equal(file.readUInt16LE(2), 1);
  const count = file.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, index) => file.readUInt8(6 + index * 16) || 256);
  assert.deepEqual(sizes, [16, 32, 48, 256]);
});

test('browser and Apple icons are available at the expected sizes', async () => {
  for (const [url, size] of [
    [publicAsset('favicon-16.png'), 16],
    [publicAsset('favicon-32.png'), 32],
    [new URL('../app/apple-icon.png', import.meta.url), 180],
  ]) {
    const image = await readFile(url);
    assert.equal(image.readUInt32BE(16), size);
    assert.equal(image.readUInt32BE(20), size);
  }
  const safariIcon = await readFile(publicAsset('safari-pinned-tab.svg'), 'utf8');
  assert.match(safariIcon, /viewBox="0 0 64 64"/);
});
