import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEntityValue } from './normalize-entity.ts';

test('нормализация сохраняет регистр адресов Base58 и путей URL', () => {
  assert.notEqual(normalizeEntityValue('CRYPTO_WALLET', 'AbCd'), normalizeEntityValue('CRYPTO_WALLET', 'abcd'));
  assert.notEqual(normalizeEntityValue('URL', 'https://example.org/A'), normalizeEntityValue('URL', 'https://example.org/a'));
  assert.equal(normalizeEntityValue('DOMAIN', ' Example.ORG '), 'example.org');
  assert.equal(normalizeEntityValue('CRYPTO_WALLET', '0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD'), '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd');
});
