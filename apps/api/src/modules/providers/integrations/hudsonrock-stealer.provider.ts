import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

export class HudsonRockStealerProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'hudsonrock-stealer',
    displayName: 'Hudson Rock — Логи инфостилеров (Cavalier)',
    description: 'Check if an email or username was compromised in infostealer malware logs (RedLine, Lumma, Vidar, Raccoon): infection date, OS, computer name, AV & IP',
    supports: [EntityKind.EMAIL, EntityKind.USERNAME],
    requiresApiKey: false,
    freeTier: 'Free Hudson Rock Cavalier OSINT API (no API key)',
    homepage: 'https://www.hudsonrock.com/free-tools',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const val = ctx.value.trim();
    const isEmail = ctx.entityKind === EntityKind.EMAIL;
    const url = isEmail
      ? `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(val.toLowerCase())}`
      : `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-username?username=${encodeURIComponent(val)}`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        'User-Agent': '0xDash-OSINT/1.0',
        Accept: 'application/json',
      },
    });

    if (res.status === 404) {
      return {
        data: {
          query: val,
          compromised: false,
          stealers_count: 0,
          message: 'No infostealer compromises found in Hudson Rock',
        },
      };
    }

    if (!res.ok) {
      throw new Error(`Hudson Rock Cavalier API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      message?: string;
      stealers?: Array<Record<string, any>>;
      total_corporate_services?: number;
      total_user_services?: number;
    };

    const stealers = Array.isArray(json.stealers) ? json.stealers : [];
    if (stealers.length === 0) {
      return {
        data: {
          query: val,
          compromised: false,
          stealers_count: 0,
          message: json.message || 'No infostealer infections detected',
        },
      };
    }

    const ips = new Set<string>();
    const sanitizedLogs = stealers.slice(0, 10).map((s) => {
      if (typeof s.ip === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s.ip.trim())) {
        ips.add(s.ip.trim());
      }
      return {
        date_compromised: s.date_compromised,
        computer_name: s.computer_name,
        operating_system: s.operating_system,
        ip: s.ip,
        malware_path: s.malware_path,
        antiviruses: Array.isArray(s.antiviruses) ? s.antiviruses.slice(0, 5) : [],
        top_logins: Array.isArray(s.top_logins) ? s.top_logins.slice(0, 8) : [],
        total_corporate_services: s.total_corporate_services,
        total_user_services: s.total_user_services,
      };
    });

    return {
      data: {
        query: val,
        compromised: true,
        stealers_count: stealers.length,
        total_corporate_services: json.total_corporate_services,
        total_user_services: json.total_user_services,
        compromised_ips: Array.from(ips),
        infections: sanitizedLogs,
      },
      relatedEntities: Array.from(ips).slice(0, 5).map((ip) => ({
        kind: EntityKind.IP,
        value: ip,
        relation: 'stealer_victim_ip',
        confidence: 0.9,
      })),
      riskSignals: [
        {
          type: 'infostealer_compromise',
          severity: 'CRITICAL' as const,
          score: 10,
          description: `Hudson Rock: ${val} appeared in ${stealers.length} infostealer log(s) (latest: ${sanitizedLogs[0]?.date_compromised || 'unknown'})`,
        },
      ],
    };
  }
}
