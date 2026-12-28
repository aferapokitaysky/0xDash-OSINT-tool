import { Socket } from 'node:net';
import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { resolvePublicTarget } from './ssrf.util';

const TOP_PORTS: Array<{ port: number; service: string; risky?: boolean }> = [
  { port: 21, service: 'FTP', risky: true },
  { port: 22, service: 'SSH', risky: true },
  { port: 23, service: 'Telnet', risky: true },
  { port: 25, service: 'SMTP' },
  { port: 53, service: 'DNS' },
  { port: 80, service: 'HTTP' },
  { port: 110, service: 'POP3' },
  { port: 143, service: 'IMAP' },
  { port: 443, service: 'HTTPS' },
  { port: 445, service: 'SMB', risky: true },
  { port: 465, service: 'SMTPS' },
  { port: 587, service: 'SMTP-Sub' },
  { port: 993, service: 'IMAPS' },
  { port: 995, service: 'POP3S' },
  { port: 1433, service: 'MSSQL', risky: true },
  { port: 3306, service: 'MySQL', risky: true },
  { port: 3389, service: 'RDP', risky: true },
  { port: 5432, service: 'PostgreSQL', risky: true },
  { port: 6379, service: 'Redis', risky: true },
  { port: 8080, service: 'HTTP-Alt' },
  { port: 8443, service: 'HTTPS-Alt' },
];

function probePort(ip: string, port: number, timeoutMs = 1_200): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    let settled = false;
    const done = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, ip);
  });
}

export class PortScanProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'port-scan',
    displayName: 'Открытые порты (Nmap / TCP)',
    description: 'Fast concurrent TCP port probe across top 21 service ports (SSH, HTTP/S, RDP, SMB, DBs) with SSRF protection',
    supports: [EntityKind.IP, EntityKind.DOMAIN],
    requiresApiKey: false,
    freeTier: 'Built-in TCP connect scanner (no API key)',
    homepage: 'https://nmap.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const { host: raw, resolvedIp: targetIp } = await resolvePublicTarget(ctx.value, 80);

    const checks = await Promise.all(
      TOP_PORTS.map(async (entry) => ({
        ...entry,
        open: await probePort(targetIp, entry.port),
      })),
    );

    const openEntries = checks.filter((c) => c.open);
    const openPorts = openEntries.map((c) => c.port);
    const openServices = openEntries.map((c) => `${c.port}/${c.service}`);
    const riskyOpen = openEntries.filter((c) => c.risky);

    const riskSignals: NonNullable<ProviderRunResult<any>['riskSignals']> = [];
    if (riskyOpen.length > 0) {
      riskSignals.push({
        type: 'exposed_sensitive_ports',
        severity: riskyOpen.some((r) => [23, 445, 3389, 6379].includes(r.port)) ? ('MEDIUM' as const) : ('LOW' as const),
        score: Math.min(8, riskyOpen.length * 2),
        description: `Exposed management/DB ports on ${targetIp}: ${riskyOpen.map((r) => `${r.port}/${r.service}`).join(', ')}`,
      });
    }

    return {
      data: {
        target: raw,
        resolved_ip: targetIp,
        scanned_ports_count: TOP_PORTS.length,
        open_ports_count: openPorts.length,
        open_ports: openPorts,
        open_services: openServices,
      },
      riskSignals,
    };
  }
}
