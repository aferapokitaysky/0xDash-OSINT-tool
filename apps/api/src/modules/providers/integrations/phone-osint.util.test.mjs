import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEnumDomain,
  buildPhoneSearchFormats,
  classifyPhoneHitUrl,
  extractPhoneSnippetIocs,
  matchesPhoneInText,
  parseOsmOverpassPhoneResponse,
  parseTelegramPhoneHtml,
} from './phone-osint.util.ts';

test('buildPhoneSearchFormats generates realistic international and domestic formats for UA, RU and US', () => {
  const ua = buildPhoneSearchFormats('380501234567', '380');
  assert.equal(ua.e164, '+380501234567');
  assert.equal(ua.spacedInternational, '+380 50 123 45 67');
  assert.equal(ua.dashedNational, '050-123-45-67');
  assert.equal(ua.parensNational, '(050) 123-45-67');
  assert.ok(ua.allSearchVariants.includes('0501234567'));

  const ru = buildPhoneSearchFormats('79161234567', '7');
  assert.equal(ru.spacedInternational, '+7 (916) 123-45-67');
  assert.equal(ru.dashedNational, '8-916-123-45-67');
  assert.equal(ru.altDomestic, '89161234567');

  const us = buildPhoneSearchFormats('14155552671', '1');
  assert.equal(us.parensNational, '(415) 555-2671');
});

test('classifyPhoneHitUrl accurately classifies social networks, messengers, classifieds, and caller ID DBs', () => {
  assert.deepEqual(classifyPhoneHitUrl('https://www.instagram.com/john_doe/'), {
    platform: 'Instagram',
    category: 'social',
    domain: 'instagram.com',
  });
  assert.deepEqual(classifyPhoneHitUrl('https://t.me/osint_channel'), {
    platform: 'Telegram',
    category: 'messenger',
    domain: 't.me',
  });
  assert.deepEqual(classifyPhoneHitUrl('https://wa.me/380501234567'), {
    platform: 'WhatsApp',
    category: 'messenger',
    domain: 'wa.me',
  });
  assert.deepEqual(classifyPhoneHitUrl('https://www.olx.ua/d/obyavlenie/test-123.html'), {
    platform: 'OLX',
    category: 'classifieds',
    domain: 'olx.ua',
  });
  assert.deepEqual(classifyPhoneHitUrl('https://www.truecaller.com/search/ua/501234567'), {
    platform: 'Truecaller',
    category: 'caller_id',
    domain: 'truecaller.com',
  });
});

test('matchesPhoneInText verifies real phone presence and rejects unrelated noise', () => {
  assert.equal(matchesPhoneInText('Contact me at +380 (50) 123-45-67 on Telegram', '380501234567', '501234567'), true);
  assert.equal(matchesPhoneInText('Call 050 123 45 67 for details', '380501234567', '501234567'), true);
  assert.equal(matchesPhoneInText('Completely unrelated article from 2026', '380501234567', '501234567'), false);
});

test('parseTelegramPhoneHtml detects public Telegram profiles vs privacy-protected stubs', () => {
  const publicHtml = `
    <html><head>
      <meta property="og:image" content="https://cdn4.cdn-telegram.org/file/real-avatar.jpg">
    </head><body>
      <div class="tgme_page_title">Alexey OSINT</div>
      <div class="tgme_page_extra">@alexey_osint</div>
      <div class="tgme_page_description">Security researcher</div>
    </body></html>
  `;
  const found = parseTelegramPhoneHtml(publicHtml, '380501234567');
  assert.equal(found.found, true);
  assert.equal(found.status, 'FOUND');
  assert.equal(found.name, 'Alexey OSINT');
  assert.equal(found.username, 'alexey_osint');
  assert.equal(found.avatar, 'https://cdn4.cdn-telegram.org/file/real-avatar.jpg');

  const hiddenHtml = `
    <html><head>
      <meta property="og:image" content="https://telegram.org/img/t_logo_2x.png">
    </head><body>
      <div class="tgme_page_title">Telegram: Contact +380501234567</div>
      <div class="tgme_page_description">If you have Telegram, you can contact +380501234567 right away.</div>
    </body></html>
  `;
  const hidden = parseTelegramPhoneHtml(hiddenHtml, '380501234567');
  assert.equal(hidden.found, false);
  assert.equal(hidden.status, 'PRIVACY_PROTECTED');
});

test('extractPhoneSnippetIocs extracts linked usernames and emails from search snippets', () => {
  const res = extractPhoneSnippetIocs([
    'Write to @dark_analyst or mail to analyst.osint@proton.me',
    'Profile: https://instagram.com/john_smith_ua and https://t.me/s/public_channel',
  ]);
  assert.ok(res.usernames.includes('dark_analyst'));
  assert.ok(res.usernames.includes('john_smith_ua'));
  assert.ok(!res.usernames.includes('s'));
  assert.deepEqual(res.emails, ['analyst.osint@proton.me']);
});

test('buildEnumDomain, disposable_sms classification, and parseOsmOverpassPhoneResponse work accurately', () => {
  assert.equal(buildEnumDomain('12025550143'), '3.4.1.0.5.5.5.2.0.2.1.e164.arpa');
  assert.equal(buildEnumDomain('123'), '');

  assert.deepEqual(classifyPhoneHitUrl('https://receive-smss.com/sms/14155552671/'), {
    platform: 'Disposable SMS',
    category: 'disposable_sms',
    domain: 'receive-smss.com',
  });

  const osm = parseOsmOverpassPhoneResponse({
    elements: [
      {
        type: 'node',
        id: 123456,
        lat: 50.4501,
        lon: 30.5234,
        tags: {
          name: 'Kyiv Security Lab',
          office: 'company',
          'addr:city': 'Kyiv',
          'addr:street': 'Khreshchatyk',
          'addr:housenumber': '10',
          website: 'https://kyivlab.example',
          email: 'info@kyivlab.example',
        },
      },
    ],
  });
  assert.equal(osm.length, 1);
  assert.equal(osm[0].name, 'Kyiv Security Lab');
  assert.equal(osm[0].address, 'Kyiv, Khreshchatyk, 10');
  assert.equal(osm[0].lat, 50.4501);
  assert.equal(osm[0].lon, 30.5234);
});
