import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind, type RelatedEntity, type RiskSignal } from '@osint/types';

export interface OpenSanctionsMatch {
  id: string;
  caption: string;
  schema: string;
  datasets: string[];
  topics: string[];
  aliases: string[];
  countries: string[];
  dates: string[];
  score: number | null;
}

export interface OpenCorporatesMatch {
  name: string;
  companyNumber?: string;
  jurisdictionCode?: string;
  incorporationDate?: string;
  currentStatus?: string;
  opencorporatesUrl?: string;
}

const SANCTIONS_DATASET_PATTERN =
  /(ofac|sanction|eu_fsf|un_sc|uk_hmt|interpol|wanted|fbi|terror|seco|dfat|au_dfat|ca_dfatd|us_bis|us_trade)/i;
const PEP_DATASET_PATTERN = /(pep|everypolitician|politician|public_office|wikidata_peps)/i;

/**
 * Classify sanctions/PEP risk level from dataset names and OpenSanctions topics.
 */
export function classifySanctionsRisk(
  datasets: string[],
  topics: string[] = [],
): 'CRITICAL' | 'HIGH' | null {
  const hasSanctionTopic = topics.some((t) =>
    /^(sanction|crime|wanted|debarment|export\.control)/i.test(t),
  );
  const hasSanctionDataset = datasets.some((d) => SANCTIONS_DATASET_PATTERN.test(d));
  if (hasSanctionTopic || hasSanctionDataset) {
    return 'CRITICAL';
  }

  const hasPepTopic = topics.some((t) => /^(role\.pep|poi)/i.test(t));
  const hasPepDataset = datasets.some((d) => PEP_DATASET_PATTERN.test(d));
  if (hasPepTopic || hasPepDataset) {
    return 'HIGH';
  }

  return null;
}

/**
 * Parse OpenSanctions `/search/default` response payload into structured matches.
 */
export function parseOpenSanctionsResults(payload: unknown): OpenSanctionsMatch[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];

  const matches: OpenSanctionsMatch[] = [];
  for (const item of results.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const props = (rec.properties && typeof rec.properties === 'object'
      ? rec.properties
      : {}) as Record<string, unknown>;

    const toStringArray = (val: unknown): string[] =>
      Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean) : [];

    const aliases = Array.from(
      new Set([...toStringArray(props.alias), ...toStringArray(props.name)]),
    ).slice(0, 10);
    const countries = Array.from(
      new Set([...toStringArray(props.country), ...toStringArray(props.nationality)]),
    );
    const dates = Array.from(
      new Set([...toStringArray(props.birthDate), ...toStringArray(props.incorporationDate)]),
    );
    const datasets = toStringArray(rec.datasets);
    const topics = toStringArray(props.topics);

    matches.push({
      id: typeof rec.id === 'string' ? rec.id : '',
      caption: typeof rec.caption === 'string' ? rec.caption : aliases[0] ?? 'Unknown',
      schema: typeof rec.schema === 'string' ? rec.schema : 'Thing',
      datasets,
      topics,
      aliases,
      countries,
      dates,
      score: typeof rec.score === 'number' ? rec.score : null,
    });
  }
  return matches;
}

/**
 * Parse OpenCorporates `/v0.4/companies/search` payload into structured corporate records.
 */
export function parseOpenCorporatesResults(payload: unknown): OpenCorporatesMatch[] {
  if (!payload || typeof payload !== 'object') return [];
  const results = (payload as { results?: Record<string, unknown> }).results;
  const companies = results?.companies;
  if (!Array.isArray(companies)) return [];

  const out: OpenCorporatesMatch[] = [];
  for (const item of companies.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const comp = (item as { company?: Record<string, unknown> }).company;
    if (!comp || typeof comp !== 'object' || typeof comp.name !== 'string') continue;
    out.push({
      name: comp.name,
      companyNumber: typeof comp.company_number === 'string' ? comp.company_number : undefined,
      jurisdictionCode:
        typeof comp.jurisdiction_code === 'string' ? comp.jurisdiction_code : undefined,
      incorporationDate:
        typeof comp.incorporation_date === 'string' ? comp.incorporation_date : undefined,
      currentStatus: typeof comp.current_status === 'string' ? comp.current_status : undefined,
      opencorporatesUrl:
        typeof comp.opencorporates_url === 'string' ? comp.opencorporates_url : undefined,
    });
  }
  return out;
}

export class OpenSanctionsCorpProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'opensanctions-corp',
    displayName: 'OpenSanctions & Corporate Watchlists',
    description:
      'Screen persons and companies against OpenSanctions (OFAC, EU, UN, PEP, Interpol) with graceful OpenCorporates registry fallback',
    supports: [EntityKind.PERSON, EntityKind.COMPANY],
    requiresApiKey: false,
    freeTier: 'Public OpenSanctions & OpenCorporates search APIs (no API key)',
    homepage: 'https://www.opensanctions.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const q = ctx.value.trim();
    if (!q) return { data: null };

    let sanctionsMatches: OpenSanctionsMatch[] = [];
    let openSanctionsError: string | undefined;

    try {
      const res = await fetch(
        `https://api.opensanctions.org/search/default?q=${encodeURIComponent(q)}&limit=10`,
        {
          signal: AbortSignal.timeout(12_000),
          headers: {
            Accept: 'application/json',
            'User-Agent': '0xDash-OSINT/1.0',
          },
        },
      );
      if (res.ok) {
        const payload = (await res.json()) as unknown;
        sanctionsMatches = parseOpenSanctionsResults(payload);
      } else {
        openSanctionsError = `OpenSanctions returned HTTP ${res.status}`;
      }
    } catch (err) {
      openSanctionsError = err instanceof Error ? err.message : String(err);
    }

    let corporateMatches: OpenCorporatesMatch[] = [];
    if (ctx.entityKind === EntityKind.COMPANY && (sanctionsMatches.length === 0 || openSanctionsError)) {
      try {
        const corpRes = await fetch(
          `https://api.opencorporates.com/v0.4/companies/search?q=${encodeURIComponent(q)}`,
          {
            signal: AbortSignal.timeout(10_000),
            headers: {
              Accept: 'application/json',
              'User-Agent': '0xDash-OSINT/1.0',
            },
          },
        );
        if (corpRes.ok) {
          const corpPayload = (await corpRes.json()) as unknown;
          corporateMatches = parseOpenCorporatesResults(corpPayload);
        }
      } catch {
        // graceful fallback — ignore secondary error
      }
    }

    const allDatasets = Array.from(new Set(sanctionsMatches.flatMap((m) => m.datasets)));
    const allTopics = Array.from(new Set(sanctionsMatches.flatMap((m) => m.topics)));
    const riskLevel = classifySanctionsRisk(allDatasets, allTopics);

    const relatedEntities: RelatedEntity[] = [];
    const seen = new Set<string>([q.toLowerCase()]);

    for (const match of sanctionsMatches.slice(0, 5)) {
      const targetKind =
        match.schema.toLowerCase() === 'person'
          ? EntityKind.PERSON
          : match.schema.toLowerCase() === 'company' ||
              match.schema.toLowerCase() === 'organization' ||
              match.schema.toLowerCase() === 'legalentity'
            ? EntityKind.COMPANY
            : ctx.entityKind;

      for (const alias of match.aliases.slice(0, 3)) {
        const norm = alias.toLowerCase();
        if (seen.has(norm) || alias.length < 2) continue;
        seen.add(norm);
        relatedEntities.push({
          kind: targetKind,
          value: alias,
          relation: 'sanctions_alias',
          confidence: 0.75,
        });
        if (relatedEntities.length >= 6) break;
      }
      if (relatedEntities.length >= 6) break;
    }

    if (relatedEntities.length < 6) {
      for (const corp of corporateMatches.slice(0, 3)) {
        const norm = corp.name.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        relatedEntities.push({
          kind: EntityKind.COMPANY,
          value: corp.name,
          relation: 'corporate_registry_match',
          confidence: 0.8,
        });
      }
    }

    const riskSignals: RiskSignal[] = [];
    if (sanctionsMatches.length > 0 && riskLevel) {
      riskSignals.push({
        type: 'sanctions_or_pep_match',
        severity: riskLevel,
        score: riskLevel === 'CRITICAL' ? 95 : 75,
        description: `Matched ${sanctionsMatches.length} OpenSanctions record(s) across datasets: ${allDatasets
          .slice(0, 5)
          .join(', ') || 'watchlists'}`,
      });
    } else if (sanctionsMatches.length > 0) {
      riskSignals.push({
        type: 'sanctions_or_pep_match',
        severity: 'HIGH',
        score: 70,
        description: `Matched ${sanctionsMatches.length} OpenSanctions entity record(s) for "${q}"`,
      });
    }

    return {
      data: {
        query: q,
        entity_kind: ctx.entityKind,
        sanctions_matches_count: sanctionsMatches.length,
        sanctions_matches: sanctionsMatches,
        datasets_matched: allDatasets,
        topics_matched: allTopics,
        opencorporates_matches: corporateMatches,
        opensanctions_note: openSanctionsError,
        opensanctions_search_url: `https://www.opensanctions.org/search/?q=${encodeURIComponent(q)}`,
      },
      relatedEntities,
      riskSignals,
    };
  }
}
