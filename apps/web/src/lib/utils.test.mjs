import assert from 'node:assert/strict';
import test from 'node:test';
import { safeAppOrHttpUrl, safeHttpUrl } from './utils.ts';

test('safeHttpUrl allows http/https and blocks dangerous or malformed URIs', () => {
  assert.equal(safeHttpUrl('https://example.com/path?a=1'), 'https://example.com/path?a=1');
  assert.equal(safeHttpUrl('http://example.org'), 'http://example.org/');
  assert.equal(safeHttpUrl('  https://0xdash.local/test  '), 'https://0xdash.local/test');

  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('JAVASCRIPT:alert(document.cookie)'), null);
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpUrl('vbscript:msgbox(1)'), null);
  assert.equal(safeHttpUrl('file:///etc/passwd'), null);
  assert.equal(safeHttpUrl('viber://chat?number=%2B380991112233'), null);
  assert.equal(safeHttpUrl('https://example.com/\nfoo'), null);
  assert.equal(safeHttpUrl(''), null);
  assert.equal(safeHttpUrl(null), null);
});

test('safeAppOrHttpUrl allows http/https and allowlisted messenger schemes only', () => {
  assert.equal(safeAppOrHttpUrl('https://t.me/username'), 'https://t.me/username');
  assert.equal(safeAppOrHttpUrl('viber://chat?number=%2B380991112233'), 'viber://chat?number=%2B380991112233');
  assert.equal(safeAppOrHttpUrl('tg://resolve?domain=test'), 'tg://resolve?domain=test');
  assert.equal(safeAppOrHttpUrl('mailto:user@example.com'), 'mailto:user@example.com');
  assert.equal(safeAppOrHttpUrl('tel:+380991112233'), 'tel:+380991112233');

  assert.equal(safeAppOrHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeAppOrHttpUrl('data:text/html;base64,PHNjcmlwdD4='), null);
  assert.equal(safeAppOrHttpUrl('file:///C:/Windows/win.ini'), null);
  assert.equal(safeAppOrHttpUrl('viber://chat\r\nEvil'), null);
});
