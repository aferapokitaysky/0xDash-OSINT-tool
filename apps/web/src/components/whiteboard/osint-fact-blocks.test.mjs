import assert from 'node:assert/strict';
import test from 'node:test';
import { extractEntityFactBlocks, normalizeGraphValue } from './osint-fact-blocks.ts';

test('normalizeGraphValue strips protocol, trailing dot, trailing slash, and whitespace', () => {
  assert.equal(normalizeGraphValue('  HTTPS://Example.COM./  '), 'example.com');
  assert.equal(normalizeGraphValue('ns1.cloudflare.com.'), 'ns1.cloudflare.com');
  assert.equal(normalizeGraphValue('http://Sub.Domain.Org/path/'), 'sub.domain.org/path');
});

test('extractEntityFactBlocks validates ports (1..65535), deduplicates, sorts ascending, and cleans CPEs', () => {
  const node = {
    id: 'n-ip',
    label: '153.75.81.200',
    kind: 'IP',
    riskScore: 0,
    results: [
      {
        id: 'r1',
        provider: 'shodan_internetdb',
        status: 'OK',
        data: {
          ports: [443, 0, -5, 70000, '22', null, 80, 443],
          cpes: ['cpe:2.3:a:nginx:nginx:1.27.5', 'cpe:/a:openbsd:openssh:9.6p1'],
          vulns: ['CVE-2024-1234'],
        },
      },
      {
        id: 'r2',
        provider: 'port_scanner',
        status: 'OK',
        data: {
          open_ports: [{ port: 22, service: 'OpenSSH' }, { port: 8080, service: 'Proxy' }, { port: 0, service: 'Bogus' }],
        },
      },
    ],
  };

  const blocks = extractEntityFactBlocks(node, new Set());
  const portsBlock = blocks.find((b) => b.categoryKey === 'ports');
  assert.ok(portsBlock, 'Expected ports fact block');

  // Invalid ports 0, -5, 70000, null must be rejected; remaining sorted 22, 80, 443, 8080
  const openPortsItem = portsBlock.items.find((i) => i.label === 'Открытые порты');
  assert.ok(openPortsItem);
  assert.equal(openPortsItem.value, '22/SSH · 80/HTTP · 443/HTTPS · 8080/Proxy');

  // CPEs cleaned
  const cpeItem = portsBlock.items.find((i) => i.label === 'ПО и ОС');
  assert.ok(cpeItem);
  assert.ok(cpeItem.value.includes('Nginx 1.27.5'));
  assert.ok(cpeItem.value.includes('Openssh 9.6p1'));
});

test('extractEntityFactBlocks extracts object SSL issuer, merges cross-provider arrays, and suppresses already-connected values', () => {
  const node = {
    id: 'n-dom',
    label: 'shoevents.org',
    kind: 'DOMAIN',
    riskScore: 10,
    results: [
      {
        id: 'r-ssl',
        provider: 'ssl_tls',
        status: 'OK',
        data: {
          issuer: { O: "Let's Encrypt", CN: 'R11' },
          subject: { CN: 'shoevents.org' },
          valid_to: '2026-08-01',
          sans: ['shoevents.org', 'www.shoevents.org', 'admin.shoevents.org'],
        },
      },
      {
        id: 'r-dns',
        provider: 'dns_records',
        status: 'OK',
        data: {
          ns: ['ns1.example.net.', 'ns2.example.net.'],
          mx: ['mail.shoevents.org.'],
          spf: 'v=spf1 include:_spf.google.com ~all',
          dmarc: 'v=DMARC1; p=reject',
        },
      },
      {
        id: 'r-http1',
        provider: 'http_headers',
        status: 'OK',
        data: {
          server: 'nginx/1.27.5',
          technologies: ['Nginx', 'React'],
          missing_security_headers: ['CSP', 'HSTS'],
        },
      },
      {
        id: 'r-http2',
        provider: 'tech_fingerprint',
        status: 'OK',
        data: {
          technologies: ['React', 'Tailwind'],
        },
      },
      {
        id: 'r-dnsbl',
        provider: 'dnsbl',
        status: 'OK',
        data: {
          listed_count: 0,
          checked_lists: 'not-a-number',
        },
      },
    ],
  };

  // Mark self, www.shoevents.org, and ns1.example.net as already on the graph
  const connected = new Set(['shoevents.org', 'www.shoevents.org', 'ns1.example.net']);
  const blocks = extractEntityFactBlocks(node, connected);

  const sslBlock = blocks.find((b) => b.categoryKey === 'ssl');
  assert.ok(sslBlock, 'Expected SSL block');
  assert.ok(sslBlock.items.some((i) => i.label === 'Издатель' && i.value === "Let's Encrypt"));
  // SAN list should exclude self ('shoevents.org') and connected ('www.shoevents.org'), keeping only 'admin.shoevents.org'
  const sanItem = sslBlock.items.find((i) => i.label === 'SAN');
  assert.ok(sanItem);
  assert.equal(sanItem.value, 'admin.shoevents.org');

  const dnsBlock = blocks.find((b) => b.categoryKey === 'dns');
  assert.ok(dnsBlock, 'Expected DNS block');
  // ns1.example.net. should be filtered out via trailing-dot normalization, leaving ns2.example.net
  const nsItem = dnsBlock.items.find((i) => i.label === 'NS');
  assert.ok(nsItem);
  assert.equal(nsItem.value, 'ns2.example.net');

  const stackBlock = blocks.find((b) => b.categoryKey === 'stack');
  assert.ok(stackBlock, 'Expected Stack block');
  const techItem = stackBlock.items.find((i) => i.label === 'Технологии');
  assert.ok(techItem);
  // Merged across both providers without duplicates
  assert.equal(techItem.value, 'Nginx, React, Tailwind');
  const secItem = stackBlock.items.find((i) => i.label === 'Нет заголовков');
  assert.ok(secItem);
  assert.equal(secItem.value, 'CSP, HSTS');

  const threatBlock = blocks.find((b) => b.categoryKey === 'threats');
  // NaN checked_lists with listed_count=0 must be ignored rather than rendering '0 / NaN'
  assert.equal(threatBlock, undefined);
});

test('extractEntityFactBlocks creates Telecom, Messengers & Socials INFO blocks for PHONE entities', () => {
  const node = {
    id: 'n-phone',
    label: '+380689573445',
    kind: 'PHONE',
    riskScore: 1,
    results: [
      {
        id: 'r-phone',
        provider: 'phone-intel',
        status: 'OK',
        data: {
          e164: '+380689573445',
          country: 'Ukraine',
          iso_code: 'UA',
          timezone: 'UTC+2',
          carrier: 'Kyivstar',
          line_type: 'MOBILE',
          messengers: [
            { platform: 'Telegram', domain: 'telegram.org', status: 'FOUND', url: 'https://t.me/alex_ua', note: 'Alex · @alex_ua' },
            { platform: 'WhatsApp', domain: 'whatsapp.com', status: 'CHECK_DIRECT', url: 'https://wa.me/380689573445', note: 'Direct link' },
            { platform: 'Signal', domain: 'signal.org', status: 'CHECK_DIRECT', url: 'https://signal.me/#p/+380689573445', note: 'Direct link' },
          ],
          found_platforms: ['Telegram', 'Instagram'],
          profiles: [{ platform: 'Instagram', url: 'https://instagram.com/alex_ua', name: '@alex_ua' }],
          discovered_usernames: ['alex_ua'],
          web_mentions: [{ title: 'Hit 1', url: 'https://instagram.com/alex_ua' }],
        },
      },
    ],
  };

  // Mark Kyivstar and +380689573445 as already connected on graph
  const connected = new Set(['+380689573445', 'kyivstar']);
  const blocks = extractEntityFactBlocks(node, connected);

  const phoneBlock = blocks.find((b) => b.categoryKey === 'phone');
  assert.ok(phoneBlock, 'Expected Telecom INFO block');
  assert.ok(phoneBlock.items.some((i) => i.label === 'Страна' && i.value === 'Ukraine (UA)'));
  // Carrier Kyivstar is already on the graph, so it must not be duplicated
  assert.ok(!phoneBlock.items.some((i) => i.label === 'Оператор'));

  const msgBlock = blocks.find((b) => b.categoryKey === 'messengers');
  assert.ok(msgBlock, 'Expected Messengers INFO block');
  const tgItem = msgBlock.items.find((i) => i.label === 'Telegram');
  assert.ok(tgItem && tgItem.href === 'https://t.me/alex_ua' && tgItem.hostname === 'telegram.org' && tgItem.badge === 'Найден');
  const waItem = msgBlock.items.find((i) => i.label === 'WhatsApp');
  assert.ok(waItem && waItem.href === 'https://wa.me/380689573445' && waItem.hostname === 'whatsapp.com' && waItem.value === 'wa.me/380689573445');

  const socBlock = blocks.find((b) => b.categoryKey === 'socials');
  assert.ok(socBlock, 'Expected Socials INFO block');
  const igItem = socBlock.items.find((i) => i.label === 'Instagram');
  assert.ok(igItem && igItem.href === 'https://instagram.com/alex_ua' && igItem.hostname === 'instagram.com');
  assert.ok(socBlock.items.some((i) => i.label === 'Связанные ники' && i.value.includes('@alex_ua')));
});

test('extractEntityFactBlocks creates Crypto, Email & Corporate INFO blocks across all remaining entity types', () => {
  const cryptoNode = {
    id: 'n-eth',
    label: '0x28c6c06298d514db089934071355e5743bf21d60',
    kind: 'CRYPTO_WALLET',
    riskScore: 0,
    results: [
      {
        id: 'r-c1',
        provider: 'crypto-blockchain',
        status: 'OK',
        data: {
          active_chains: ['eth', 'arb'],
          total_usd: 125430.5,
          tx_count: 842,
          labels: ['Binance Hot Wallet'],
        },
      },
      {
        id: 'r-c2',
        provider: 'ens-resolver',
        status: 'OK',
        data: { ens_name: 'treasury.eth' },
      },
    ],
  };
  const cryptoBlocks = extractEntityFactBlocks(cryptoNode, new Set());
  const cBlock = cryptoBlocks.find((b) => b.categoryKey === 'crypto');
  assert.ok(cBlock, 'Expected Crypto INFO block');
  assert.ok(cBlock.items.some((i) => i.label === 'Активные сети' && i.value === 'ETH, ARB'));
  assert.ok(cBlock.items.some((i) => i.label === 'ENS' && i.value === 'treasury.eth'));
  assert.ok(cBlock.items.some((i) => i.label === 'Метки / Биржи' && i.value.includes('Binance Hot Wallet')));

  const emailNode = {
    id: 'n-em',
    label: 'analyst@example.org',
    kind: 'EMAIL',
    riskScore: 0,
    results: [
      {
        id: 'r-e1',
        provider: 'email-intel',
        status: 'OK',
        data: { smtp_status: 'exists', smtp_starttls: true, gravatar_found: true },
      },
      {
        id: 'r-e2',
        provider: 'holehe',
        status: 'OK',
        data: { registered_services: ['github', 'twitter', 'spotify'] },
      },
    ],
  };
  const emailBlocks = extractEntityFactBlocks(emailNode, new Set());
  const eBlock = emailBlocks.find((b) => b.categoryKey === 'email');
  assert.ok(eBlock, 'Expected Email INFO block');
  assert.ok(eBlock.items.some((i) => i.label === 'SMTP проверка' && i.value.includes('250 OK')));
  assert.ok(eBlock.items.some((i) => i.label === 'Сервисы (регистрации)' && i.value.includes('github')));

  const corpNode = {
    id: 'n-corp',
    label: 'ACME Holdings Ltd',
    kind: 'COMPANY',
    riskScore: 0,
    results: [
      {
        id: 'r-g1',
        provider: 'gleif-company',
        status: 'OK',
        data: { lei: '5493001KJTIIGC8Y1R12', jurisdiction: 'GB', entity_status: 'ACTIVE' },
      },
    ],
  };
  const corpBlocks = extractEntityFactBlocks(corpNode, new Set());
  const gBlock = corpBlocks.find((b) => b.categoryKey === 'corp');
  assert.ok(gBlock, 'Expected Corporate INFO block');
  assert.ok(gBlock.items.some((i) => i.label === 'LEI' && i.value === '5493001KJTIIGC8Y1R12'));
});

test('extractEntityFactBlocks deduplicates HTTP rows across http-headers and web-tech-trackers', () => {
  const node = {
    id: 'n-spa',
    label: 'casino.example.com',
    kind: 'DOMAIN',
    riskScore: 0,
    results: [
      {
        id: 'r-hdr',
        provider: 'http-headers',
        status: 'OK',
        data: {
          status_code: 200,
          title: 'Slot Crash Casino',
          missing_security_headers: ['CSP'],
        },
      },
      {
        id: 'r-wapp',
        provider: 'web-tech-trackers',
        status: 'OK',
        data: {
          http_status: 200,
          technologies: ['React', 'Vite', 'TypeScript'],
          tech_details: [
            { name: 'React', group: 'framework', website: 'https://react.dev', confidence: 95 },
            { name: 'PixiJS', group: 'library', website: 'https://pixijs.com', confidence: 85 },
          ],
        },
      },
    ],
  };

  const blocks = extractEntityFactBlocks(node, new Set());
  const stackBlock = blocks.find((b) => b.categoryKey === 'stack');
  assert.ok(stackBlock, 'Expected stack INFO block');
  const httpRows = stackBlock.items.filter((i) => i.label === 'HTTP');
  assert.equal(httpRows.length, 1, 'HTTP row must not be duplicated');
  assert.equal(httpRows[0].value, '200 · Slot Crash Casino');
  const techRow = stackBlock.items.find((i) => i.label === 'Технологии');
  assert.ok(techRow && techRow.value.includes('React') && techRow.value.includes('PixiJS'));
});

test('extractEntityFactBlocks safely handles malformed viber percent-encoding and rejects control-char URLs', () => {
  const node = {
    id: 'n-bad-url',
    label: '+380689573445',
    kind: 'PHONE',
    riskScore: 0,
    results: [
      {
        id: 'r-p',
        provider: 'phone-intel',
        status: 'OK',
        data: {
          messengers: [
            { platform: 'Viber', domain: 'viber.com', status: 'CHECK_DIRECT', url: 'viber://chat?number=%E0%A4%A' },
            { platform: 'Evil', domain: 'evil.com', status: 'FOUND', url: 'https://evil.com/\u0000bad' },
          ],
        },
      },
    ],
  };

  const blocks = extractEntityFactBlocks(node, new Set());
  const msgBlock = blocks.find((b) => b.categoryKey === 'messengers');
  assert.ok(msgBlock, 'Expected messengers block without throwing URIError');
  const viberItem = msgBlock.items.find((i) => i.label === 'Viber');
  assert.ok(viberItem && viberItem.value === '%E0%A4%A');
  assert.equal(msgBlock.items.find((i) => i.label === 'Evil')?.href, undefined);
});
