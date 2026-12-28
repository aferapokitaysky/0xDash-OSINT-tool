import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getProviderBlockId,
  groupProvidersIntoBlocks,
} from './provider-blocks.ts';

test('getProviderBlockId classifies all 7 logical OSINT blocks accurately', () => {
  assert.equal(getProviderBlockId('breach-databases-all'), 'breaches');
  assert.equal(getProviderBlockId('xposedornot-breach'), 'breaches');
  assert.equal(getProviderBlockId('hudsonrock-stealer'), 'breaches');
  assert.equal(getProviderBlockId('username-osint'), 'socmint');
  assert.equal(getProviderBlockId('opensanctions-corp'), 'corp-sanctions');
  assert.equal(getProviderBlockId('crypto-blockchain'), 'crypto');
  assert.equal(getProviderBlockId('bgp-asn'), 'network');
  assert.equal(getProviderBlockId('crtsh-history'), 'web-recon');
  assert.equal(getProviderBlockId('nvd-cisa-kev'), 'threat-intel');
  assert.equal(getProviderBlockId('custom-solana-tracker'), 'crypto');
});

test('groupProvidersIntoBlocks groups cleanly and puts enabled providers before key-required ones', () => {
  const groups = groupProvidersIntoBlocks([
    { name: 'virustotal', displayName: 'VirusTotal', enabled: false },
    { name: 'shodan', displayName: 'Shodan InternetDB', enabled: true },
    { name: 'ip-geo', displayName: 'GeoIP / ASN', enabled: true },
    { name: 'breach-databases-all', displayName: 'База утечек', enabled: true },
    { name: 'ssl-cert', displayName: 'SSL/TLS Cert', enabled: true },
  ]);

  assert.deepEqual(
    groups.map((g) => g.meta.id),
    ['breaches', 'network', 'web-recon', 'threat-intel'],
  );
  assert.equal(groups[3].enabledCount, 1);
  assert.deepEqual(
    groups[3].providers.map((p) => p.name),
    ['shodan', 'virustotal'],
  );
});
