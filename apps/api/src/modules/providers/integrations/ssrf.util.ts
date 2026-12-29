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

/**
 * Expands any valid IPv6 literal (compressed, uncompressed, or embedded IPv4 tail)
 * into 8 numeric 16-bit hextets. Returns null if malformed.
 */
function parseIpv6Hextets(raw: string): number[] | null {
  const cleaned = raw.split('%')[0].toLowerCase();
  let work = cleaned;

  // Convert embedded IPv4 suffix (e.g. ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:127.0.0.1) to 2 hextets
  const lastColon = work.lastIndexOf(':');
  if (lastColon !== -1 && work.slice(lastColon + 1).includes('.')) {
    const v4 = work.slice(lastColon + 1).split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    work = `${work.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = work.split('::');
  if (halves.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const items = part.split(':');
    const out: number[] = [];
    for (const item of items) {
      if (!/^[0-9a-f]{1,4}$/.test(item)) return null;
      out.push(parseInt(item, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const full = parsePart(halves[0]);
    return full && full.length === 8 ? full : null;
  }

  const left = parsePart(halves[0]);
  const right = parsePart(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

export function isPrivateIp(rawIp: string): boolean {
  const lower = stripIpv6Brackets(rawIp).toLowerCase();
  const ver = isIP(lower);
  if (ver === 4) {
    return isPrivateIpv4Octets(lower.split('.').map(Number));
  }
  if (ver === 6) {
    const h = parseIpv6Hextets(lower);
    if (!h) return true; // Fail closed on malformed IPv6

    const isZeroPrefix5 = h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0;
    const isZeroPrefix6 = isZeroPrefix5 && h[5] === 0;

    // :: (unspecified) and ::1 (loopback)
    if (isZeroPrefix6 && h[6] === 0 && (h[7] === 0 || h[7] === 1)) return true;

    // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::0:0/96)
    if (isZeroPrefix5 && (h[5] === 0xffff || h[5] === 0)) {
      const octets = [(h[6] >> 8) & 0xff, h[6] & 0xff, (h[7] >> 8) & 0xff, h[7] & 0xff];
      if (isPrivateIpv4Octets(octets)) return true;
    }

    // NAT64 well-known prefix (64:ff9b::/96) — check embedded IPv4
    if (h[0] === 0x0064 && h[1] === 0xff9b && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
      const octets = [(h[6] >> 8) & 0xff, h[6] & 0xff, (h[7] >> 8) & 0xff, h[7] & 0xff];
      if (isPrivateIpv4Octets(octets)) return true;
    }

    // 6to4 (2002::/16) — check embedded IPv4 in h[1], h[2]
    if (h[0] === 0x2002) {
      const octets = [(h[1] >> 8) & 0xff, h[1] & 0xff, (h[2] >> 8) & 0xff, h[2] & 0xff];
      if (isPrivateIpv4Octets(octets)) return true;
    }

    // Teredo (2001:0000::/32)
    if (h[0] === 0x2001 && h[1] === 0x0000) return true;

    // Link-local (fe80::/10), Unique Local (fc00::/7), Multicast (ff00::/8)
    if ((h[0] & 0xffc0) === 0xfe80) return true;
    if ((h[0] & 0xfe00) === 0xfc00) return true;
    if ((h[0] & 0xff00) === 0xff00) return true;

    return false;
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

/**
 * Streams an HTTP Response up to `maxBytes` and cancels the stream once capped,
 * preventing unbounded memory allocation (OOM DoS) on hostile target servers.
 */
export async function readCappedBuffer(res: Response, maxBytes: number): Promise<Buffer> {
  const contentLen = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(contentLen) && contentLen > maxBytes * 4) {
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    throw new Error(`Response exceeds maximum allowed size (${maxBytes} bytes)`);
  }
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return Buffer.from(ab.slice(0, maxBytes));
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
  return Buffer.concat(chunks, total);
}

export async function readCappedText(res: Response, maxBytes: number): Promise<string> {
  const buf = await readCappedBuffer(res, maxBytes);
  return buf.toString('utf8');
}
