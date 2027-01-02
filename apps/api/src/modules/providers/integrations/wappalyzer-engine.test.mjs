import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectTechnologies,
  groupDetectedTechnologies,
  parseCookieNames,
  pickSameOriginEntryScript,
} from './wappalyzer-engine.ts';

test('detectTechnologies identifies Next.js + React + Node.js + Nginx + Cloudflare with versions', () => {
  const items = detectTechnologies({
    url: 'https://example.com',
    headers: {
      server: 'nginx/1.27.3',
      'cf-ray': '8c1234567890-FRA',
      'x-powered-by': 'Next.js',
    },
    cookies: parseCookieNames(['__cf_bm=abc123; Path=/; HttpOnly']),
    html: '<!doctype html><html><head><script src="/_next/static/chunks/main.js"></script><script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123456"></script></head><body><div id="__next"></div><script id="__NEXT_DATA__">{}</script></body></html>',
  });

  const byName = new Map(items.map((t) => [t.name, t]));
  assert.equal(byName.get('Nginx')?.version, '1.27.3');
  assert.equal(byName.has('Cloudflare'), true);
  assert.equal(byName.has('Next.js'), true);
  // Implied chains
  assert.equal(byName.has('React'), true);
  assert.equal(byName.has('Node.js'), true);
  assert.equal(byName.has('JavaScript'), true);
  assert.equal(byName.has('Google Analytics'), true);
});

test('detectTechnologies identifies CSR Vite + React + PixiJS + Socket.IO SPA from entry bundle snippet', () => {
  const html = '<!doctype html><html><head><title>Slot Crash Casino</title><script type="module" crossorigin src="/assets/index-B8x9kL2p.js"></script></head><body><div id="root"></div></body></html>';
  const entry = pickSameOriginEntryScript('https://casino.example/', ['/assets/index-B8x9kL2p.js', 'https://cdn.other.com/x.js']);
  assert.equal(entry, 'https://casino.example/assets/index-B8x9kL2p.js');

  const items = detectTechnologies({
    url: 'https://casino.example/',
    headers: { server: 'traefik' },
    html,
    scriptBundleSnippet: 'var x = __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED; PIXI.Application; EIO=4&transport=websocket; --tw-ring-offset-width: 0px;',
  });

  const names = new Set(items.map((t) => t.name));
  assert.equal(names.has('Vite'), true);
  assert.equal(names.has('React'), true);
  assert.equal(names.has('PixiJS'), true);
  assert.equal(names.has('Socket.IO'), true);
  assert.equal(names.has('Tailwind CSS'), true);
  assert.equal(names.has('Traefik'), true);
  assert.equal(names.has('Go'), true);
  assert.equal(names.has('JavaScript'), true);
});

test('detectTechnologies extracts WordPress + PHP versions from meta & headers and groups cleanly', () => {
  const items = detectTechnologies({
    url: 'https://blog.example/',
    headers: { server: 'Apache/2.4.58', 'x-powered-by': 'PHP/8.2.15' },
    cookies: ['PHPSESSID', 'wp-settings-1'],
    html: '<meta name="generator" content="WordPress 6.5.2"><link rel="stylesheet" href="/wp-content/themes/theme/style.css">',
  });

  const byName = new Map(items.map((t) => [t.name, t]));
  assert.equal(byName.get('WordPress')?.version, '6.5.2');
  assert.equal(byName.get('PHP')?.version, '8.2.15');
  assert.equal(byName.get('Apache')?.version, '2.4.58');
  const grouped = groupDetectedTechnologies(items);
  assert.ok(grouped.language?.includes('PHP 8.2.15'));
  assert.ok(grouped.cms?.includes('WordPress 6.5.2'));
  assert.ok(grouped.server?.includes('Apache 2.4.58'));
});

test('detectTechnologies resists polynomial ReDoS on crafted 200KB HTML & JS bundles', () => {
  const craftedHtml = '<script '.repeat(25_000) + '<meta '.repeat(10_000);
  const craftedBundle = 'createClient' + ' '.repeat(120_000);
  const t0 = performance.now();
  const items = detectTechnologies({
    url: 'https://adversarial.example/',
    headers: {},
    html: craftedHtml,
    scriptBundleSnippet: craftedBundle,
  });
  const elapsedMs = performance.now() - t0;
  assert.ok(Array.isArray(items));
  assert.ok(elapsedMs < 1000, `Expected linear runtime (<1000ms), took ${elapsedMs.toFixed(1)}ms`);
});
