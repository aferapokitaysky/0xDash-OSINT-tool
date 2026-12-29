import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { promises as dns } from 'node:dns';
import { createHash, randomBytes } from 'node:crypto';
import * as net from 'node:net';
import { resolvePublicTarget } from './ssrf.util';

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com',
  'yopmail.com', 'trashmail.com', 'sharklasers.com', 'dispostable.com',
  'getnada.com', 'temp-mail.org', 'mohmal.com', 'maildrop.cc',
]);

interface SmtpProbeResult {
  mx_host: string;
  reachable: boolean;
  banner?: string;
  starttls?: boolean;
  rcpt_code?: number;
  rcpt_response?: string;
  catch_all?: boolean;
  mailbox_status: 'exists' | 'not_found' | 'catch_all' | 'greylisted_or_blocked' | 'port25_unreachable';
}

async function probeSmtpMailbox(mxHost: string, targetEmail: string): Promise<SmtpProbeResult> {
  // Defense-in-depth against SMTP command injection (CRLF / angle brackets / control chars)
  if (/[\r\n<>\s\x00-\x1f\x7f]/.test(targetEmail) || /[\r\n<>\s\x00-\x1f\x7f]/.test(mxHost)) {
    return { mx_host: mxHost, reachable: false, mailbox_status: 'greylisted_or_blocked' };
  }
  try {
    const target = await resolvePublicTarget(mxHost, 25);
    return await new Promise<SmtpProbeResult>((resolve) => {
      const socket = net.createConnection({ host: target.resolvedIp, port: 25 });
      socket.setTimeout(5_000);

      let settled = false;
      const done = (res: SmtpProbeResult) => {
        if (settled) return;
        settled = true;
        try {
          socket.write('QUIT\r\n');
        } catch {
          // ignore
        }
        socket.destroy();
        resolve(res);
      };

      const domain = targetEmail.split('@')[1] || 'example.com';
      const fakeUser = `oxdash-probe-${randomBytes(5).toString('hex')}@${domain}`;
      let step: 'banner' | 'ehlo' | 'mailfrom' | 'rcpt_target' | 'rcpt_fake' = 'banner';
      let banner = '';
      let starttls = false;
      let rcptCode: number | undefined;
      let rcptResponse = '';
      let buffer = '';

      const processLine = (line: string) => {
        const match = /^(\d{3})([ -])(.*)$/.exec(line);
        if (!match) return;
        const code = Number(match[1]);
        const sep = match[2];
        const text = match[3].trim();

        if (step === 'ehlo' && /STARTTLS/i.test(text)) {
          starttls = true;
        }
        // Wait for final line of multi-line SMTP reply (space instead of hyphen)
        if (sep === '-') return;

        if (step === 'banner') {
          banner = `${code} ${text}`.slice(0, 160);
          if (code !== 220) {
            done({ mx_host: mxHost, reachable: true, banner, mailbox_status: 'greylisted_or_blocked' });
            return;
          }
          step = 'ehlo';
          socket.write('EHLO oxdash.local\r\n');
        } else if (step === 'ehlo') {
          step = 'mailfrom';
          socket.write('MAIL FROM:<verify@oxdash.local>\r\n');
        } else if (step === 'mailfrom') {
          if (code >= 400) {
            done({ mx_host: mxHost, reachable: true, banner, starttls, rcpt_code: code, rcpt_response: text.slice(0, 160), mailbox_status: 'greylisted_or_blocked' });
            return;
          }
          step = 'rcpt_target';
          socket.write(`RCPT TO:<${targetEmail}>\r\n`);
        } else if (step === 'rcpt_target') {
          rcptCode = code;
          rcptResponse = text.slice(0, 160);
          if (code >= 250 && code < 260) {
            // Probe a random non-existent address to detect catch-all servers
            step = 'rcpt_fake';
            socket.write(`RCPT TO:<${fakeUser}>\r\n`);
          } else if (code === 550 || code === 551 || code === 553) {
            done({
              mx_host: mxHost,
              reachable: true,
              banner,
              starttls,
              rcpt_code: rcptCode,
              rcpt_response: rcptResponse,
              catch_all: false,
              mailbox_status: 'not_found',
            });
          } else {
            done({
              mx_host: mxHost,
              reachable: true,
              banner,
              starttls,
              rcpt_code: rcptCode,
              rcpt_response: rcptResponse,
              mailbox_status: 'greylisted_or_blocked',
            });
          }
        } else if (step === 'rcpt_fake') {
          const isCatchAll = code >= 250 && code < 260;
          done({
            mx_host: mxHost,
            reachable: true,
            banner,
            starttls,
            rcpt_code: rcptCode,
            rcpt_response: rcptResponse,
            catch_all: isCatchAll,
            mailbox_status: isCatchAll ? 'catch_all' : 'exists',
          });
        }
      };

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (buffer.length > 32_768) {
          done({ mx_host: mxHost, reachable: Boolean(banner), banner: banner || undefined, starttls, mailbox_status: 'greylisted_or_blocked' });
          return;
        }
        let idx = buffer.indexOf('\n');
        while (idx !== -1) {
          const line = buffer.slice(0, idx).replace(/\r$/, '');
          buffer = buffer.slice(idx + 1);
          processLine(line);
          idx = buffer.indexOf('\n');
        }
      });

      socket.on('timeout', () => {
        done({ mx_host: mxHost, reachable: false, mailbox_status: 'port25_unreachable' });
      });
      socket.on('error', () => {
        done({ mx_host: mxHost, reachable: false, mailbox_status: 'port25_unreachable' });
      });
      socket.on('close', () => {
        done({ mx_host: mxHost, reachable: Boolean(banner), banner: banner || undefined, starttls, rcpt_code: rcptCode, rcpt_response: rcptResponse || undefined, mailbox_status: 'greylisted_or_blocked' });
      });
    });
  } catch {
    return { mx_host: mxHost, reachable: false, mailbox_status: 'port25_unreachable' };
  }
}

function extractPhonesFromText(text?: string | null): string[] {
  if (!text) return [];
  const matches = text.match(/\+\d[\d\s\-()]{7,18}\d/g) ?? [];
  const normalized = new Set<string>();
  for (const m of matches) {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 15) {
      normalized.add(`+${digits}`);
    }
  }
  return Array.from(normalized);
}

export class EmailIntelProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'email-intel',
    displayName: 'Email SMTP Verify, MX/SPF/DMARC & Gravatar',
    description: 'Live RFC 5321 SMTP RCPT TO & catch-all probe, MX/SPF/DMARC posture, disposable check, Gravatar/GitHub profiles & public phone extraction',
    supports: [EntityKind.EMAIL],
    requiresApiKey: false,
    freeTier: 'Public DNS, SMTP port 25 probe & Gravatar (no API key)',
    homepage: 'https://gravatar.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const email = ctx.value.trim().toLowerCase();
    // Strict RFC-safe email validation (rejects CRLF, whitespace, angle brackets, control chars)
    if (
      email.length > 254 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
    ) {
      return { data: { email, error: 'Invalid email format' } };
    }
    const domain = email.split('@')[1];
    const md5 = createHash('md5').update(email).digest('hex');

    const [mxRes, txtRes, dmarcRes, gravatarRes, ghRes] = await Promise.allSettled([
      dns.resolveMx(domain),
      dns.resolveTxt(domain),
      dns.resolveTxt(`_dmarc.${domain}`),
      fetch(`https://www.gravatar.com/${md5}.json`, {
        signal: AbortSignal.timeout(6_000),
        headers: { 'User-Agent': '0xDash-OSINT/1.0' },
      }).then(async (r) => (r.ok ? r.json() : null)),
      fetch(`https://api.github.com/search/users?q=${encodeURIComponent(`${email} in:email`)}&per_page=3`, {
        signal: AbortSignal.timeout(6_000),
        headers: { 'User-Agent': '0xDash-OSINT/1.0', Accept: 'application/vnd.github+json' },
      }).then(async (r) => (r.ok ? r.json() : null)),
    ]);

    const sortedMx =
      mxRes.status === 'fulfilled'
        ? [...mxRes.value].sort((a, b) => a.priority - b.priority).map((m) => m.exchange)
        : [];
    const txtFlat = txtRes.status === 'fulfilled' ? txtRes.value.map((r) => r.join('')) : [];
    const spf = txtFlat.find((t) => t.toLowerCase().startsWith('v=spf1'));
    const dmarcFlat = dmarcRes.status === 'fulfilled' ? dmarcRes.value.map((r) => r.join('')) : [];
    const dmarc = dmarcFlat.find((t) => t.toLowerCase().startsWith('v=dmarc1'));
    const gravatarData = gravatarRes.status === 'fulfilled' ? (gravatarRes.value as any)?.entry?.[0] : null;
    const ghUsers: Array<{ login: string; html_url: string; bio?: string }> =
      ghRes.status === 'fulfilled' && Array.isArray((ghRes.value as any)?.items)
        ? (ghRes.value as any).items
        : [];
    const isDisposable = DISPOSABLE_DOMAINS.has(domain);

    // Live RFC 5321 SMTP handshake verification against primary MX (strictly SSRF-safe)
    const smtpProbe = sortedMx.length > 0 ? await probeSmtpMailbox(sortedMx[0], email) : null;

    const gravatarAccounts: string[] = Array.isArray(gravatarData?.accounts)
      ? gravatarData.accounts.map((a: any) => a.url).filter(Boolean)
      : [];

    // Extract any publicly listed phone numbers from Gravatar profile or public bio
    const publicPhones = new Set<string>();
    if (Array.isArray(gravatarData?.phoneNumbers)) {
      for (const entry of gravatarData.phoneNumbers) {
        const val = typeof entry === 'string' ? entry : entry?.value;
        for (const p of extractPhonesFromText(String(val || ''))) {
          publicPhones.add(p);
        }
      }
    }
    for (const p of extractPhonesFromText(gravatarData?.aboutMe)) {
      publicPhones.add(p);
    }
    for (const u of ghUsers) {
      for (const p of extractPhonesFromText(u.bio)) {
        publicPhones.add(p);
      }
    }
    const discoveredPhones = Array.from(publicPhones);

    const discoveredUsernames = Array.from(
      new Set([
        ...ghUsers.map((u) => u.login).filter(Boolean),
        ...(gravatarData?.preferredUsername ? [String(gravatarData.preferredUsername)] : []),
      ]),
    );

    const riskSignals: Array<{ type: string; severity: 'INFO' | 'LOW' | 'MEDIUM'; score: number; description: string }> = [];
    if (isDisposable) {
      riskSignals.push({
        type: 'disposable_email',
        severity: 'MEDIUM',
        score: 5,
        description: `Email uses a known disposable/temporary domain (${domain})`,
      });
    }
    if (sortedMx.length === 0) {
      riskSignals.push({
        type: 'no_mx_records',
        severity: 'LOW',
        score: 2,
        description: `Domain ${domain} has no MX records`,
      });
    }
    if (smtpProbe) {
      riskSignals.push({
        type: 'smtp_verification',
        severity: smtpProbe.mailbox_status === 'not_found' ? 'LOW' : 'INFO',
        score: smtpProbe.mailbox_status === 'not_found' ? 2 : 1,
        description: `SMTP (${smtpProbe.mx_host}): status=${smtpProbe.mailbox_status}${smtpProbe.rcpt_code ? ` (RCPT ${smtpProbe.rcpt_code})` : ''}${smtpProbe.starttls ? ', STARTTLS' : ''}`,
      });
    }
    if (discoveredPhones.length > 0) {
      riskSignals.push({
        type: 'public_phone_linked',
        severity: 'INFO',
        score: 2,
        description: `Found ${discoveredPhones.length} publicly listed phone number(s) linked to ${email}: ${discoveredPhones.join(', ')}`,
      });
    }

    return {
      data: {
        email,
        domain,
        disposable: isDisposable,
        mx_records: sortedMx,
        spf: spf || 'missing',
        dmarc: dmarc || 'missing',
        smtp_status: smtpProbe?.mailbox_status ?? 'no_mx',
        smtp_mx_host: smtpProbe?.mx_host,
        smtp_banner: smtpProbe?.banner,
        smtp_starttls: smtpProbe?.starttls,
        smtp_rcpt_code: smtpProbe?.rcpt_code,
        smtp_rcpt_response: smtpProbe?.rcpt_response,
        smtp_catch_all: smtpProbe?.catch_all,
        gravatar_found: Boolean(gravatarData),
        gravatar_name: gravatarData?.displayName,
        gravatar_location: gravatarData?.currentLocation,
        gravatar_url: gravatarData?.profileUrl,
        gravatar_accounts: gravatarAccounts.slice(0, 6),
        github_matched_usernames: ghUsers.map((u) => u.login),
        discovered_usernames: discoveredUsernames,
        public_phones: discoveredPhones,
        smtp_note: 'RFC 5321 SMTP verifies mailbox existence, catch-all & STARTTLS; linked phone numbers are extracted only from public OSINT profiles (Gravatar/GitHub).',
      },
      relatedEntities: [
        {
          kind: EntityKind.DOMAIN,
          value: domain,
          relation: 'email_domain',
          confidence: 1.0,
        },
        ...discoveredUsernames.slice(0, 3).map((u) => ({
          kind: EntityKind.USERNAME,
          value: u,
          relation: 'email_to_username',
          confidence: 0.9,
        })),
        ...discoveredPhones.slice(0, 3).map((phone) => ({
          kind: EntityKind.PHONE,
          value: phone,
          relation: 'email_public_phone',
          confidence: 0.85,
        })),
        ...gravatarAccounts.slice(0, 4).map((url) => ({
          kind: EntityKind.URL,
          value: url,
          relation: 'gravatar_social',
          confidence: 0.85,
        })),
      ],
      riskSignals,
    };
  }
}
