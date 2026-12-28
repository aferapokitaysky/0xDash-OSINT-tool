import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<any | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(7_000),
      headers: {
        'User-Agent': '0xDash-OSINT/1.0',
        Accept: 'application/json',
        ...headers,
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export class PersonPublicIntelProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'person-public-intel',
    displayName: 'Персона: ORCID, OpenAlex & Wikipedia/Wikidata',
    description: 'Search public biographies, researcher profiles (ORCID), academic affiliations (OpenAlex) and Wikidata entries for a person or email',
    supports: [EntityKind.PERSON, EntityKind.EMAIL],
    requiresApiKey: false,
    freeTier: 'Free public ORCID, OpenAlex & Wikimedia APIs (no API key)',
    homepage: 'https://orcid.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const isEmail = ctx.entityKind === EntityKind.EMAIL;

    const orcidQuery = isEmail ? `email:"${raw}"` : raw;
    const [orcidRes, openAlexRes, wikiRes] = await Promise.all([
      fetchJson(
        `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(orcidQuery)}&rows=5`,
        { Accept: 'application/vnd.orcid+json' },
      ),
      !isEmail
        ? fetchJson(`https://api.openalex.org/authors?search=${encodeURIComponent(raw)}&per-page=5`)
        : Promise.resolve(null),
      !isEmail
        ? fetchJson(
            `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(raw)}&language=en&format=json&limit=5`,
          )
        : Promise.resolve(null),
    ]);

    const orcidItems: Array<Record<string, any>> = Array.isArray(orcidRes?.['expanded-result'])
      ? orcidRes['expanded-result'].slice(0, 5).map((r: any) => ({
          orcid_id: r['orcid-id'],
          url: `https://orcid.org/${r['orcid-id']}`,
          name: [r['given-names'], r['family-names']].filter(Boolean).join(' '),
          credit_name: r['credit-name'],
          institutions: Array.isArray(r['institution-name']) ? r['institution-name'].slice(0, 4) : [],
          emails: Array.isArray(r.email) ? r.email.slice(0, 3) : [],
        }))
      : [];

    const openAlexItems: Array<Record<string, any>> = Array.isArray(openAlexRes?.results)
      ? openAlexRes.results.slice(0, 5).map((a: any) => ({
          id: a.id,
          name: a.display_name,
          orcid: a.orcid,
          works_count: a.works_count,
          cited_by_count: a.cited_by_count,
          affiliations: Array.isArray(a.affiliations)
            ? a.affiliations.slice(0, 3).map((af: any) => af?.institution?.display_name).filter(Boolean)
            : [],
        }))
      : [];

    const wikidataItems: Array<Record<string, any>> = Array.isArray(wikiRes?.search)
      ? wikiRes.search.slice(0, 4).map((w: any) => ({
          id: w.id,
          label: w.label,
          description: w.description,
          url: w.concepturi || `https://www.wikidata.org/wiki/${w.id}`,
        }))
      : [];

    const relatedEntities: Array<{ kind: EntityKind; value: string; relation: string; confidence: number }> = [];
    const seen = new Set<string>();
    const addRel = (kind: EntityKind, value: string | undefined | null, relation: string, confidence: number) => {
      const clean = (value || '').trim();
      if (!clean) return;
      const k = `${kind}:${clean.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      relatedEntities.push({ kind, value: clean, relation, confidence });
    };

    for (const o of orcidItems.slice(0, 2)) {
      if (isEmail && o.name) addRel(EntityKind.PERSON, o.name, 'orcid_person', 0.9);
      for (const inst of o.institutions || []) {
        addRel(EntityKind.COMPANY, inst, 'orcid_affiliation', 0.8);
      }
      for (const em of o.emails || []) {
        if (em.toLowerCase() !== raw.toLowerCase()) addRel(EntityKind.EMAIL, em, 'orcid_email', 0.9);
      }
    }
    for (const a of openAlexItems.slice(0, 2)) {
      for (const inst of a.affiliations || []) {
        addRel(EntityKind.COMPANY, inst, 'academic_affiliation', 0.75);
      }
    }

    const totalHits = orcidItems.length + openAlexItems.length + wikidataItems.length;

    return {
      data: {
        query: raw,
        total_matches: totalHits,
        orcid_profiles: orcidItems,
        openalex_authors: openAlexItems,
        wikidata_entries: wikidataItems,
      },
      relatedEntities,
      riskSignals: totalHits > 0
        ? [{
            type: 'person_public_records',
            severity: 'INFO' as const,
            score: 1,
            description: `Found ${totalHits} public profile(s) across ORCID (${orcidItems.length}), OpenAlex (${openAlexItems.length}) & Wikidata (${wikidataItems.length})`,
          }]
        : [],
    };
  }
}
