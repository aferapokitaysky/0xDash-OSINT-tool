import { 
  BaseProvider, 
  ProviderAuthError,
  ProviderMetadata, 
  ProviderRateLimitError,
  ProviderRunContext, 
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import axios from 'axios';

export class ShodanProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'shodan',
    displayName: 'Shodan InternetDB',
    description: 'Quick lookup for open ports, vulnerabilities, and hostnames (uses full Shodan Host API when API key is configured)',
    supports: [EntityKind.IP],
    requiresApiKey: false, // InternetDB is free and doesn't require key, full Host API uses key when set
    freeTier: 'Unlimited for InternetDB; optional API key for full Shodan Host data',
    homepage: 'https://internetdb.shodan.io/',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const value = ctx.value.trim();
    const encoded = encodeURIComponent(value);

    try {
      const url = ctx.apiKey
        ? `https://api.shodan.io/shodan/host/${encoded}?key=${encodeURIComponent(ctx.apiKey)}`
        : `https://internetdb.shodan.io/${encoded}`;
      const response = await axios.get(url, {
        timeout: ctx.apiKey ? 8000 : 5000,
      });

      const data = response.data;
      if (!data) return { data: null };
      const returnedIp = data.ip_str ?? data.ip;
      if (returnedIp && returnedIp !== value) return { data: null };

      const vulns: string[] = Array.isArray(data.vulns) ? data.vulns : [];
      const ports: number[] = Array.isArray(data.ports) ? data.ports : [];
      const hostnames: string[] = Array.isArray(data.hostnames) ? data.hostnames : [];

      const riskSignals = [];
      if (vulns.length > 0) {
        riskSignals.push({
          type: 'vulnerabilities_detected',
          severity: 'HIGH' as const,
          score: Math.min(vulns.length * 2, 10),
          description: `Detected ${vulns.length} CVEs: ${vulns.slice(0, 5).join(', ')}`,
        });
      }

      if (ports.length > 0) {
        riskSignals.push({
          type: 'open_ports',
          severity: 'INFO' as const,
          score: 1,
          description: `Open ports: ${ports.join(', ')}`,
        });
      }

      return {
        data,
        riskSignals,
        relatedEntities: hostnames.map((h: string) => ({
          kind: EntityKind.DOMAIN,
          value: h,
          relation: 'resolves_to',
          confidence: 1.0,
        })),
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        if (status === 404) return { data: null };
        if (status === 401 || status === 403) throw new ProviderAuthError('shodan', `HTTP ${status}`);
        if (status === 429) throw new ProviderRateLimitError('shodan');
      }
      throw error;
    }
  }
}
