import { isIP } from 'node:net';
import * as tls from 'node:tls';
import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { resolvePublicTarget } from './ssrf.util';

function fetchTlsCert(
  resolvedIp: string,
  host: string,
  port: number,
): Promise<{ cert: tls.PeerCertificate; protocol: string | null }> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host: resolvedIp,
        port,
        servername: isIP(host) ? undefined : host,
        rejectUnauthorized: false,
        timeout: 7_000,
      },
      () => {
        const cert = socket.getPeerCertificate(false);
        const protocol = socket.getProtocol();
        socket.end();
        if (!cert || !Object.keys(cert).length) {
          reject(new Error('No peer TLS certificate presented'));
          return;
        }
        resolve({ cert, protocol });
      },
    );
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error('TLS handshake timed out'));
    });
    socket.on('error', (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

export class SslCertProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'ssl-cert',
    displayName: 'SSL/TLS Certificate Inspector',
    description: 'Live TLS handshake inspection: SAN domains, issuer, expiry, SHA-256 fingerprint, and TLS protocol version',
    supports: [EntityKind.DOMAIN, EntityKind.IP, EntityKind.URL],
    requiresApiKey: false,
    freeTier: 'Direct TLS handshake (no API key)',
    homepage: 'https://crt.sh',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const { host, resolvedIp, port } = await resolvePublicTarget(ctx.value, 443);
    const { cert, protocol } = await fetchTlsCert(resolvedIp, host, port);

    const rawSan = cert.subjectaltname || '';
    const sanDomains = Array.from(
      new Set(
        rawSan
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.startsWith('DNS:'))
          .map((s) => s.slice(4).replace(/^\*\./, '').toLowerCase())
          .filter((d) => d && d !== host && d.includes('.')),
      ),
    );

    const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
    const daysRemaining = validTo ? Math.floor((validTo.getTime() - Date.now()) / 86_400_000) : null;
    const isExpired = daysRemaining !== null && daysRemaining < 0;
    const isSelfSigned = Boolean(cert.subject?.CN && cert.issuer?.CN && cert.subject.CN === cert.issuer.CN);

    const riskSignals: ProviderRunResult<any>['riskSignals'] = [];
    if (isExpired) {
      riskSignals.push({
        type: 'ssl_expired',
        severity: 'MEDIUM' as const,
        score: 5,
        description: `TLS certificate on ${host}:${port} expired (${cert.valid_to})`,
      });
    } else if (isSelfSigned) {
      riskSignals.push({
        type: 'ssl_self_signed',
        severity: 'LOW' as const,
        score: 3,
        description: `Self-signed TLS certificate detected on ${host}:${port}`,
      });
    }

    return {
      data: {
        host,
        port,
        protocol: protocol || 'unknown',
        subject_cn: cert.subject?.CN || undefined,
        subject_org: cert.subject?.O || undefined,
        issuer_cn: cert.issuer?.CN || undefined,
        issuer_org: cert.issuer?.O || undefined,
        valid_from: cert.valid_from,
        valid_to: cert.valid_to,
        days_remaining: daysRemaining,
        fingerprint_sha256: cert.fingerprint256,
        serial_number: cert.serialNumber,
        san_count: sanDomains.length,
        san_domains: sanDomains.slice(0, 15),
      },
      relatedEntities: sanDomains.slice(0, 8).map((domain) => ({
        kind: EntityKind.DOMAIN,
        value: domain,
        relation: 'tls_san',
        confidence: 0.9,
      })),
      riskSignals,
    };
  }
}
