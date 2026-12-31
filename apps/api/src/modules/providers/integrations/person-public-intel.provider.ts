import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import {
  generatePersonHandleCandidates,
  hasCyrillic,
  transliterateToLatin,
} from './socmint-utils';
import { readCappedText } from './ssrf.util';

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
    const raw = await readCappedText(res, 512_000);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(7_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; 0xDash-OSINT/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml, text/html',
      },
    });
    if (!res.ok) return null;
    return await readCappedText(res, 120_000);
  } catch {
    return null;
  }
}

function stripTags(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchBingMentions(query: string, limit = 10): Promise<Array<{ title: string; url: string; domain: string; snippet: string; source: string }>> {
  const xml = await fetchText(`https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=${limit}`);
  if (!xml) return [];
  const items: Array<{ title: string; url: string; domain: string; snippet: string; source: string }> = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && items.length < limit) {
    const block = m[1];
    const title = stripTags(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link = stripTags(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const desc = stripTags(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    if (!title || !/^https?:\/\//i.test(link)) continue;
    let domain = '';
    try {
      domain = new URL(link).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      continue;
    }
    items.push({ title: title.slice(0, 160), url: link, domain, snippet: desc.slice(0, 240), source: 'bing' });
  }
  return items;
}

export class PersonPublicIntelProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'person-public-intel',
    displayName: 'Персона: Wikipedia, Wikidata, ORCID, GitHub & Поиск',
    description: 'Deep public person OSINT: RU/UK→EN transliteration, Wikipedia/Wikidata (ru/uk/en), ORCID, OpenAlex, GitHub users, handle generator, live web mentions & Google Dorks',
    supports: [EntityKind.PERSON, EntityKind.EMAIL],
    requiresApiKey: false,
    freeTier: 'Free public ORCID, OpenAlex, Wikimedia, GitHub & Bing RSS (no API key)',
    homepage: 'https://orcid.org',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const isEmail = ctx.entityKind === EntityKind.EMAIL;
    const isCyr = !isEmail && hasCyrillic(raw);
    const latinName = isCyr ? transliterateToLatin(raw) : raw;
    const searchName = latinName || raw;
    const candidateHandles = !isEmail ? generatePersonHandleCandidates(raw) : [];

    const orcidQuery = isEmail ? `email:"${raw}"` : searchName;
    const wikiLang = isCyr ? 'ru' : 'en';

    const [orcidRes, openAlexRes, wikiEnRes, wikiLocalRes, wikiSummaryRes, ghUsersRes, webMentions] = await Promise.all([
      fetchJson(
        `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(orcidQuery)}&rows=5`,
        { Accept: 'application/vnd.orcid+json' },
      ),
      !isEmail
        ? fetchJson(`https://api.openalex.org/authors?search=${encodeURIComponent(searchName)}&per-page=5`)
        : Promise.resolve(null),
      !isEmail
        ? fetchJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(searchName)}&language=en&format=json&limit=4`)
        : Promise.resolve(null),
      isCyr
        ? fetchJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(raw)}&language=ru&format=json&limit=4`)
        : Promise.resolve(null),
      !isEmail
        ? fetchJson(`https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(raw.replace(/\s+/g, '_'))}`)
        : Promise.resolve(null),
      !isEmail
        ? fetchJson(`https://api.github.com/search/users?q=${encodeURIComponent(`"${searchName}" in:fullname`)}&per_page=5`, {
            Accept: 'application/vnd.github+json',
          })
        : Promise.resolve(null),
      !isEmail ? searchBingMentions(`"${raw}"`, 10) : Promise.resolve([]),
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

    const rawWikiList = [
      ...(Array.isArray(wikiLocalRes?.search) ? wikiLocalRes.search : []),
      ...(Array.isArray(wikiEnRes?.search) ? wikiEnRes.search : []),
    ];
    const seenWikiIds = new Set<string>();
    const wikidataItems: Array<Record<string, any>> = [];
    for (const w of rawWikiList) {
      if (!w?.id || seenWikiIds.has(w.id)) continue;
      seenWikiIds.add(w.id);
      wikidataItems.push({
        id: w.id,
        label: w.label,
        description: w.description,
        url: w.concepturi || `https://www.wikidata.org/wiki/${w.id}`,
      });
      if (wikidataItems.length >= 5) break;
    }

    const wikipediaSummary =
      wikiSummaryRes?.type === 'standard' && wikiSummaryRes?.extract
        ? {
            title: wikiSummaryRes.title,
            description: wikiSummaryRes.description,
            extract: String(wikiSummaryRes.extract).slice(0, 360),
            url: wikiSummaryRes.content_urls?.desktop?.page,
            avatar_url: wikiSummaryRes.thumbnail?.source,
          }
        : null;

    const githubProfiles: Array<{ platform: string; username: string; url: string; avatar?: string; category: string }> =
      Array.isArray(ghUsersRes?.items)
        ? ghUsersRes.items.slice(0, 5).map((u: any) => ({
            platform: 'GitHub',
            username: u.login,
            url: u.html_url,
            avatar: u.avatar_url,
            category: 'dev',
          }))
        : [];

    const googleDorks = !isEmail
      ? [
          {
            label: `Google: "${raw}"`,
            url: `https://www.google.com/search?q=${encodeURIComponent(`"${raw}"`)}`,
          },
          ...(isCyr && latinName !== raw
            ? [
                {
                  label: `Latin: "${latinName}"`,
                  url: `https://www.google.com/search?q=${encodeURIComponent(`"${latinName}"`)}`,
                },
              ]
            : []),
          {
            label: 'Соцсети (LinkedIn / FB / IG / VK / TG)',
            url: `https://www.google.com/search?q=${encodeURIComponent(`"${raw}" (site:linkedin.com OR site:facebook.com OR site:instagram.com OR site:vk.com OR site:t.me)`)}`,
          },
          {
            label: 'Резюме и документы (PDF / DOCX)',
            url: `https://www.google.com/search?q=${encodeURIComponent(`"${raw}" (filetype:pdf OR filetype:docx OR "CV" OR "резюме")`)}`,
          },
          {
            label: 'Компании и реестры',
            url: `https://www.google.com/search?q=${encodeURIComponent(`"${raw}" ("директор" OR "founder" OR "CEO" OR "ООО" OR "ТОВ" OR "LLC")`)}`,
          },
        ]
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
    for (const gh of githubProfiles.slice(0, 3)) {
      addRel(EntityKind.USERNAME, gh.username, 'github_fullname_match', 0.75);
      addRel(EntityKind.SOCIAL_PROFILE, gh.url, 'profile_github', 0.78);
    }
    if (wikipediaSummary?.url) {
      addRel(EntityKind.URL, wikipediaSummary.url, 'wikipedia_bio', 0.9);
    }

    const totalHits =
      orcidItems.length +
      openAlexItems.length +
      wikidataItems.length +
      githubProfiles.length +
      (wikipediaSummary ? 1 : 0);

    return {
      data: {
        query: raw,
        ...(isCyr && latinName !== raw ? { transliterated_name: latinName } : {}),
        total_matches: totalHits,
        avatar_url: wikipediaSummary?.avatar_url || githubProfiles[0]?.avatar,
        ...(wikipediaSummary ? { wikipedia: wikipediaSummary } : {}),
        candidate_handles: candidateHandles,
        github_profiles: githubProfiles,
        orcid_profiles: orcidItems,
        openalex_authors: openAlexItems,
        wikidata_entries: wikidataItems,
        web_mentions_count: webMentions.length,
        web_mentions: webMentions,
        google_dorks: googleDorks,
      },
      relatedEntities,
      riskSignals: totalHits > 0
        ? [{
            type: 'person_public_records',
            severity: 'INFO' as const,
            score: 1,
            description: `Found ${totalHits} public profile(s): Wikipedia (${wikipediaSummary ? 1 : 0}), GitHub (${githubProfiles.length}), ORCID (${orcidItems.length}), OpenAlex (${openAlexItems.length}), Wikidata (${wikidataItems.length})`,
          }]
        : [],
    };
  }
}
