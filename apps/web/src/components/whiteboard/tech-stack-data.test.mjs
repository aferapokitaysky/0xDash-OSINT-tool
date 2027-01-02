import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractTechStackFromResults,
  groupTechStack,
  parseTechToken,
  techHostname,
} from './tech-stack-data.ts';

test('parseTechToken extracts clean name and version from server/powered-by strings', () => {
  assert.deepEqual(parseTechToken('nginx/1.27.5'), { name: 'nginx', version: '1.27.5' });
  assert.deepEqual(parseTechToken('Apache/2.4.58 (Ubuntu)'), { name: 'Apache', version: '2.4.58' });
  assert.deepEqual(parseTechToken('PHP/8.3.1'), { name: 'PHP', version: '8.3.1' });
  assert.deepEqual(parseTechToken('React'), { name: 'React' });
});

test('techHostname extracts clean domain for favicon resolution', () => {
  assert.equal(techHostname('https://www.php.net/docs'), 'php.net');
  assert.equal(techHostname('https://nextjs.org'), 'nextjs.org');
  assert.equal(techHostname(''), '');
});

test('extractTechStackFromResults merges Wappalyzer tech_details with legacy flat arrays, headers, and SSL CN hints', () => {
  const results = [
    {
      id: 'r1',
      provider: 'web-tech-trackers',
      status: 'OK',
      durationMs: 120,
      fetchedAt: '2026-01-01T00:00:00Z',
      data: {
        technologies: ['React', 'Vite', 'Socket.IO'],
        tech_details: [
          { name: 'React', group: 'framework', version: '18.3.1', website: 'https://react.dev', confidence: 95 },
          { name: 'TypeScript', group: 'language', website: 'https://www.typescriptlang.org', confidence: 90 },
          { name: 'PixiJS', group: 'library', website: 'https://pixijs.com', confidence: 85 },
        ],
      },
    },
    {
      id: 'r2',
      provider: 'http-headers',
      status: 'OK',
      durationMs: 80,
      fetchedAt: '2026-01-01T00:00:00Z',
      data: {
        server: 'nginx/1.27.5',
        x_powered_by: 'Express',
      },
    },
    {
      id: 'r3',
      provider: 'ssl-cert',
      status: 'OK',
      durationMs: 40,
      fetchedAt: '2026-01-01T00:00:00Z',
      data: {
        subject: { CN: 'TRAEFIK DEFAULT CERT' },
      },
    },
  ];

  const items = extractTechStackFromResults(results);
  const byName = new Map(items.map((i) => [i.name, i]));

  assert.equal(byName.get('React')?.version, '18.3.1');
  assert.equal(byName.get('React')?.group, 'framework');
  assert.equal(byName.get('React')?.website, 'https://react.dev');

  assert.equal(byName.get('TypeScript')?.group, 'language');
  assert.equal(byName.get('Vite')?.website, 'https://vite.dev');
  assert.equal(byName.get('Socket.IO')?.website, 'https://socket.io');
  assert.equal(byName.get('PixiJS')?.website, 'https://pixijs.com');

  assert.equal(byName.get('Nginx')?.version, '1.27.5');
  assert.equal(byName.get('Nginx')?.group, 'server');
  assert.equal(byName.get('Express')?.group, 'framework');
  assert.equal(byName.get('Traefik')?.group, 'server');

  const groups = groupTechStack(items);
  assert.equal(groups[0].group, 'language');
  assert.ok(groups.some((g) => g.group === 'framework' && g.items.some((i) => i.name === 'React')));
  assert.ok(groups.some((g) => g.group === 'server' && g.items.some((i) => i.name === 'Traefik')));
});
