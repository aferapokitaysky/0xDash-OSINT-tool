import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BgpViewPeeringDbProvider,
  normalizeAsn,
  parseBgpViewPeers,
  parsePeeringDbResponse,
} from './bgpview-peeringdb.provider.ts';
import {
  NvdCisaKevProvider,
  parseCisaKevCatalog,
  extractNvdCvss,
} from './nvd-cisa-kev.provider.ts';
import {
  OpenSanctionsCorpProvider,
  classifySanctionsRisk,
  parseOpenSanctionsResults,
  parseOpenCorporatesResults,
} from './opensanctions-corp.provider.ts';
import {
  WaybackDiffProvider,
  extractHtmlSnapshotSummary,
  computeWaybackDiff,
} from './wayback-diff.provider.ts';
import {
  SecEdgarProvider,
  parseSecCompanyTickers,
  matchCompanyTicker,
  parseEdgarSearchHits,
} from './sec-edgar.provider.ts';
import {
  PassiveSubdomainsProvider,
  normalizeDomain,
  isValidSubdomainOf,
  parseHackerTargetHostsearch,
  parseOtxPassiveDns,
} from './passive-subdomains.provider.ts';

test('All 6 providers expose expected metadata, supports, and zero-API-key config', () => {
  const bgp = new BgpViewPeeringDbProvider();
  assert.equal(bgp.meta.name, 'bgpview-peeringdb');
  assert.deepEqual(bgp.meta.supports, ['ASN', 'IP']);
  assert.equal(bgp.meta.requiresApiKey, false);
  assert.equal(bgp.isEnabled(), true);

  const nvd = new NvdCisaKevProvider();
  assert.equal(nvd.meta.name, 'nvd-cisa-kev');
  assert.deepEqual(nvd.meta.supports, ['IP', 'DOMAIN']);
  assert.equal(nvd.meta.requiresApiKey, false);

  const sanctions = new OpenSanctionsCorpProvider();
  assert.equal(sanctions.meta.name, 'opensanctions-corp');
  assert.deepEqual(sanctions.meta.supports, ['PERSON', 'COMPANY']);
  assert.equal(sanctions.meta.requiresApiKey, false);

  const wb = new WaybackDiffProvider();
  assert.equal(wb.meta.name, 'wayback-diff');
  assert.deepEqual(wb.meta.supports, ['DOMAIN', 'URL']);
  assert.equal(wb.meta.requiresApiKey, false);

  const sec = new SecEdgarProvider();
  assert.equal(sec.meta.name, 'sec-edgar');
  assert.deepEqual(sec.meta.supports, ['COMPANY']);
  assert.equal(sec.meta.requiresApiKey, false);

  const passive = new PassiveSubdomainsProvider();
  assert.equal(passive.meta.name, 'passive-subdomains');
  assert.deepEqual(passive.meta.supports, ['DOMAIN']);
  assert.equal(passive.meta.requiresApiKey, false);
});

test('BgpViewPeeringDb helpers normalize ASNs and parse PeeringDB/BGPView payloads', () => {
  assert.equal(normalizeAsn('AS13335'), '13335');
  assert.equal(normalizeAsn('  as 15169 '), '15169');
  assert.equal(normalizeAsn('64512'), '64512');
  assert.equal(normalizeAsn('not-an-asn'), null);
  assert.equal(normalizeAsn('AS0'), null);

  const pdb = parsePeeringDbResponse({
    data: [
      {
        id: 4224,
        name: 'Cloudflare',
        website: 'https://www.cloudflare.com',
        policy_general: 'Open',
        ix_count: 300,
        fac_count: 250,
      },
    ],
  });
  assert.ok(pdb);
  assert.equal(pdb.name, 'Cloudflare');
  assert.equal(pdb.policyGeneral, 'Open');
  assert.equal(pdb.ixCount, 300);

  const peers = parseBgpViewPeers({
    data: {
      ipv4_peers: [
        { asn: 174, name: 'COGENT-174', country_code: 'US' },
        { asn: 3356, name: 'LEVEL3', country_code: 'US' },
      ],
      ipv6_peers: [
        { asn: 174, name: 'COGENT-174', country_code: 'US' },
        { asn: 6939, name: 'HURRICANE', country_code: 'US' },
      ],
    },
  });
  assert.equal(peers.length, 3);
  assert.deepEqual(
    peers.map((p) => p.asn),
    [174, 3356, 6939],
  );
});

test('NvdCisaKev helpers parse CISA KEV catalog and NVD CVSS v3.1 metrics', () => {
  const kevMap = parseCisaKevCatalog({
    vulnerabilities: [
      {
        cveID: 'cve-2021-44228',
        vendorProject: 'Apache',
        product: 'Log4j2',
        vulnerabilityName: 'Apache Log4j2 Remote Code Execution',
        knownRansomwareCampaignUse: 'Known',
      },
    ],
  });
  assert.equal(kevMap.size, 1);
  assert.equal(kevMap.get('CVE-2021-44228')?.product, 'Log4j2');

  const nvd = extractNvdCvss({
    vulnerabilities: [
      {
        cve: {
          descriptions: [{ lang: 'en', value: 'Remote code execution via JNDI lookup.' }],
          metrics: {
            cvssMetricV31: [
              {
                cvssData: {
                  baseScore: 10.0,
                  baseSeverity: 'CRITICAL',
                  vectorString: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H',
                },
              },
            ],
          },
        },
      },
    ],
  });
  assert.equal(nvd.cvssScore, 10.0);
  assert.equal(nvd.cvssSeverity, 'CRITICAL');
  assert.match(nvd.description ?? '', /JNDI/);
});

test('OpenSanctionsCorp helpers classify risk and parse OpenSanctions/OpenCorporates payloads', () => {
  assert.equal(classifySanctionsRisk(['us_ofac_sdn'], ['sanction']), 'CRITICAL');
  assert.equal(classifySanctionsRisk(['everypolitician'], ['role.pep']), 'HIGH');
  assert.equal(classifySanctionsRisk(['gleif'], []), null);

  const matches = parseOpenSanctionsResults({
    results: [
      {
        id: 'NK-123',
        caption: 'Acme Shell Corp',
        schema: 'Company',
        datasets: ['us_ofac_sdn', 'eu_fsf'],
        score: 0.92,
        properties: {
          alias: ['Acme Holdings Ltd'],
          country: ['cy'],
          incorporationDate: ['2015-04-01'],
          topics: ['sanction'],
        },
      },
    ],
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].caption, 'Acme Shell Corp');
  assert.deepEqual(matches[0].aliases, ['Acme Holdings Ltd']);

  const corps = parseOpenCorporatesResults({
    results: {
      companies: [
        {
          company: {
            name: 'ACME CORP',
            company_number: '123456',
            jurisdiction_code: 'us_de',
            current_status: 'Active',
          },
        },
      ],
    },
  });
  assert.equal(corps.length, 1);
  assert.equal(corps[0].companyNumber, '123456');
});

test('WaybackDiff helpers extract HTML summaries and compute structural diff', () => {
  const oldHtml = `
    <html>
      <head>
        <title>Old Brand &amp; Co</title>
        <meta name="description" content="Legacy widget factory" />
      </head>
      <body>
        <a href="https://partner.example.com/about">Partner</a>
        <a href="https://legacy.example.org/docs">Legacy</a>
        <p>Widget manufacturing telemetry platform telemetry</p>
      </body>
    </html>
  `;
  const newHtml = `
    <html>
      <head>
        <title>New Brand AI</title>
        <meta name="description" content="Modern cloud platform" />
      </head>
      <body>
        <a href="https://partner.example.com/about">Partner</a>
        <a href="https://cloud.example.io/api">Cloud</a>
        <p>Cloud security analytics platform security</p>
      </body>
    </html>
  `;

  const earliest = extractHtmlSnapshotSummary(oldHtml);
  const latest = extractHtmlSnapshotSummary(newHtml);
  assert.equal(earliest.title, 'Old Brand & Co');
  assert.equal(latest.title, 'New Brand AI');

  const diff = computeWaybackDiff(earliest, latest, '20190101000000', '20250101000000', 12);
  assert.equal(diff.titleChanged, true);
  assert.equal(diff.metaDescriptionChanged, true);
  assert.deepEqual(diff.addedLinks, ['https://cloud.example.io/api']);
  assert.deepEqual(diff.removedLinks, ['https://legacy.example.org/docs']);
  assert.equal(diff.snapshotCount, 12);
});

test('SecEdgar helpers parse company_tickers.json, match tickers, and parse EFTS hits', () => {
  const entries = parseSecCompanyTickers({
    '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
    '1': { cik_str: 789019, ticker: 'MSFT', title: 'MICROSOFT CORP' },
  });
  assert.equal(entries.length, 2);
  assert.equal(entries[0].cik, '0000320193');

  assert.equal(matchCompanyTicker(entries, 'AAPL')?.title, 'Apple Inc.');
  assert.equal(matchCompanyTicker(entries, 'microsoft')?.ticker, 'MSFT');
  assert.equal(matchCompanyTicker(entries, 'nonexistent'), null);

  const filings = parseEdgarSearchHits({
    hits: {
      hits: [
        {
          _source: {
            form: '10-K',
            file_date: '2025-11-01',
            display_names: ['Apple Inc. (AAPL)'],
            ciks: ['0000320193'],
            adsh: '0000320193-25-000077',
          },
        },
      ],
    },
  });
  assert.equal(filings.length, 1);
  assert.equal(filings[0].form, '10-K');
  assert.match(filings[0].filingUrl ?? '', /edgar\/data\/320193\/000032019325000077/);
});

test('PassiveSubdomains helpers validate subdomains and parse HackerTarget & OTX payloads', () => {
  assert.equal(normalizeDomain('https://*.Example.COM/path'), 'example.com');
  assert.equal(isValidSubdomainOf('api.example.com', 'example.com'), true);
  assert.equal(isValidSubdomainOf('evil-example.com', 'example.com'), false);
  assert.equal(isValidSubdomainOf('bad host.example.com', 'example.com'), false);

  const ht = parseHackerTargetHostsearch(
    'api.example.com,1.2.3.4\nmail.example.com,5.6.7.8\nevil.com,9.9.9.9\n',
    'example.com',
  );
  assert.deepEqual(ht.subdomains, ['api.example.com', 'mail.example.com']);
  assert.deepEqual(ht.ips, ['1.2.3.4', '5.6.7.8', '9.9.9.9']);

  const htError = parseHackerTargetHostsearch('API count exceeded - Increase Quota', 'example.com');
  assert.deepEqual(htError.subdomains, []);

  const otx = parseOtxPassiveDns(
    {
      passive_dns: [
        { hostname: 'vpn.example.com', address: '10.20.30.40' },
        { hostname: 'other.org', address: '11.22.33.44' },
      ],
    },
    'example.com',
  );
  assert.deepEqual(otx.subdomains, ['vpn.example.com']);
  assert.deepEqual(otx.ips, ['10.20.30.40', '11.22.33.44']);
});
