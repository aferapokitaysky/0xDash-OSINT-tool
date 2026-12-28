import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, parseHostAndPort, stripIpv6Brackets } from './ssrf.util.ts';

test('stripIpv6Brackets strips brackets only around bracketed literals', () => {
  assert.equal(stripIpv6Brackets('[::1]'), '::1');
  assert.equal(stripIpv6Brackets('[2606:4700:4700::1111]'), '2606:4700:4700::1111');
  assert.equal(stripIpv6Brackets('8.8.8.8'), '8.8.8.8');
});

test('isPrivateIp blocks private, loopback, link-local, CGNAT, multicast, and IPv4-mapped IPv6', () => {
  for (const ip of [
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.0.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '240.0.0.1',
    '::1',
    '[::1]',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
  ]) {
    assert.equal(isPrivateIp(ip), true, `Expected ${ip} to be blocked as private/reserved`);
  }
});

test('isPrivateIp allows public IPv4 and IPv6 addresses', () => {
  for (const ip of ['1.1.1.1', '8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPrivateIp(ip), false, `Expected ${ip} to be allowed as public`);
  }
});

test('parseHostAndPort parses URLs, host:port, and bracketed IPv6 literals', () => {
  assert.deepEqual(parseHostAndPort('https://example.com:8443/path?a=1'), { host: 'example.com', port: 8443 });
  assert.deepEqual(parseHostAndPort('[2606:4700:4700::1111]:443'), { host: '2606:4700:4700::1111', port: 443 });
  assert.deepEqual(parseHostAndPort('2606:4700:4700::1111', 443), { host: '2606:4700:4700::1111', port: 443 });
  assert.throws(() => parseHostAndPort('example.com:99999'), /Invalid port/);
  assert.throws(() => parseHostAndPort('[::1'), /Malformed IPv6/);
});
