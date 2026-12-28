import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export function stripIpv6Brackets(host: string): string {
  const trimmed = host.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function isPrivateIpv4Octets(p: number[]): boolean {
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  return (
    p[0] === 0 ||
    p[0] === 10 ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    p[0] === 127 ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 0 && p[2] === 0) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) ||
    p[0] >= 224
  );
}

export function isPrivateIp(rawIp: string): boolean {
  const lower = stripIpv6Brackets(rawIp).toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('ff')
  ) {
    return true;
  }

  // Handle IPv4-mapped IPv6 in dotted form (::ffff:127.0.0.1) or hex form (::ffff:7f00:1)
  if (lower.startsWith('::ffff:')) {
    const tail = lower.slice(7);
    if (tail.includes('.')) {
      return isPrivateIpv4Octets(tail.split('.').map(Number));
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        return isPrivateIpv4Octets([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
      }
    }
  }

  return isPrivateIpv4Octets(lower.split('.').map(Number));
}

export function parseHostAndPort(raw: string, defaultPort = 443): { host: string; port: number } {
  const cleaned = raw.trim().replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0];
  let hostPart = cleaned;
  let portPart: string | undefined;

  if (cleaned.startsWith('[')) {
    const closing = cleaned.indexOf(']');
    if (closing === -1) throw new Error('Malformed IPv6 literal');
    hostPart = cleaned.slice(1, closing);
    const rest = cleaned.slice(closing + 1);
    if (rest.startsWith(':')) portPart = rest.slice(1);
  } else if (isIP(cleaned) === 6) {
    hostPart = cleaned;
  } else {
    const colonIdx = cleaned.lastIndexOf(':');
    if (colonIdx !== -1) {
      hostPart = cleaned.slice(0, colonIdx);
      portPart = cleaned.slice(colonIdx + 1);
    }
  }

  const host = stripIpv6Brackets(hostPart).toLowerCase();
  const port = portPart ? Number(portPart) : defaultPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid port');
  }
  return { host, port };
}

export async function resolvePublicTarget(
  raw: string,
  defaultPort = 443,
): Promise<{ host: string; resolvedIp: string; port: number }> {
  const { host, port } = parseHostAndPort(raw, defaultPort);
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Private or internal hostnames are blocked');
  }

  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private or reserved IP addresses are blocked');
    return { host, resolvedIp: host, port };
  }

  if (!host.includes('.')) throw new Error('Single-label internal hostnames are blocked');
  const records = await lookup(host, { all: true });
  if (!records.length) throw new Error('Could not resolve hostname');
  for (const r of records) {
    if (isPrivateIp(r.address)) throw new Error('Hostname resolves to a private or reserved IP');
  }
  return { host, resolvedIp: records[0].address, port };
}

export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  const defaultPort = parsed.protocol === 'http:' ? 80 : 443;
  const hostWithPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  await resolvePublicTarget(hostWithPort, defaultPort);
  return parsed;
}
