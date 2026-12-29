import test from 'node:test';
import assert from 'node:assert/strict';
import {
  transliterateToLatin,
  generatePersonHandleCandidates,
  generateHandleVariants,
  extractIocsFromBios,
  computeCrossPlatformCorrelations,
} from './socmint-utils.ts';

test('transliterateToLatin converts Russian and Ukrainian names accurately', () => {
  assert.equal(transliterateToLatin('Иван Петров'), 'Ivan Petrov');
  assert.equal(transliterateToLatin('Олександр Коваленко'), 'Oleksandr Kovalenko');
});

test('generatePersonHandleCandidates builds realistic latin handle patterns', () => {
  const handles = generatePersonHandleCandidates('Иван Петров');
  assert.ok(handles.includes('ivanpetrov'));
  assert.ok(handles.includes('ivan_petrov'));
  assert.ok(handles.includes('ipetrov'));
});

test('generateHandleVariants suggests separator permutations without duplicating input', () => {
  const variants = generateHandleVariants('john_doe');
  assert.ok(variants.includes('johndoe'));
  assert.ok(variants.includes('john.doe'));
  assert.ok(!variants.includes('john_doe'));
});

test('extractIocsFromBios finds emails, crypto wallets, alt handles, and domains', () => {
  const res = extractIocsFromBios(
    [
      'Contact: alice@example.org | TG: @alice_sec | ETH: 0x80675ae6394c90a3fa969d2cb268567866136a5d | https://t.me/alice_channel | https://alicesec.io',
    ],
    'alice_main',
  );
  assert.deepEqual(res.emails, ['alice@example.org']);
  assert.deepEqual(res.wallets, ['0x80675ae6394c90a3fa969d2cb268567866136a5d']);
  assert.ok(res.altHandles.includes('alice_sec'));
  assert.ok(res.altHandles.includes('alice_channel'));
  assert.ok(res.domains.includes('alicesec.io'));
});

test('computeCrossPlatformCorrelations scores shared identity attributes across platforms', () => {
  const { score, correlations } = computeCrossPlatformCorrelations([
    { platform: 'GitHub', name: 'Alice Smith', email: 'alice@example.org', website: 'https://alicesec.io' },
    { platform: 'GitLab', name: 'Alice Smith', website: 'https://alicesec.io/' },
    { platform: 'Telegram', name: 'Alice Smith' },
  ]);
  assert.ok(score >= 80);
  assert.ok(correlations.some((c) => c.signal === 'Имя' && c.platforms.length === 3));
  assert.ok(correlations.some((c) => c.signal === 'Сайт' && c.platforms.length === 2));
});
