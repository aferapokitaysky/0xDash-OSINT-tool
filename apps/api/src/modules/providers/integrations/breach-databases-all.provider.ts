import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

async function fetchJsonWithStatus(
  url: string,
  timeoutMs = 8_000,
  extraHeaders: Record<string, string> = {},
  init?: { method?: string; body?: string },
): Promise<{ ok: boolean; status: number; data: any | null }> {
  try {
    const res = await fetch(url, {
      method: init?.method || 'GET',
      body: init?.body,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': '0xDash-OSINT/1.0',
        Accept: 'application/json',
        ...extraHeaders,
      },
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: await res.json() };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/**
 * Normalizes breach names across different databases so e.g.
 * "LinkedIn.com", "LinkedIn", "linkedin_2021" merge into ONE canonical record.
 */
function canonicalBreachKey(rawName: string): string {
  return rawName
    .toLowerCase()
    .replace(/\.(com|net|org|io|ru|ua|co|uk|de|fr|info|biz)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

interface MergedBreach {
  name: string;
  date?: string;
  confirmed_by: string[];
  exposed_data: string[];
}

export class BreachDatabasesAllProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'breach-databases-all',
    displayName: 'База утечек (до 14 баз: XposedOrNot, LeakCheck, HudsonRock, COMB, EmailRep, Psbdmp, HIBP, DeHashed, IntelX, Snusbase)',
    description: 'One-click parallel breach, paste & infostealer aggregator across 8 free databases + 6 optional keyed databases with canonical cross-source deduplication',
    supports: [EntityKind.EMAIL, EntityKind.USERNAME, EntityKind.DOMAIN, EntityKind.PHONE],
    requiresApiKey: false,
    freeTier: '8 free databases out-of-the-box + 6 optional keyed breach DBs',
    homepage: 'https://xposedornot.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const kind = ctx.entityKind;
    const normalized = kind === EntityKind.EMAIL || kind === EntityKind.DOMAIN ? raw.toLowerCase() : raw;

    // Optional commercial/freemium keys (read from env; zero-key free DBs always run)
    const hibpKey = process.env.HIBP_API_KEY?.trim() || '';
    const leakCheckProKey = process.env.LEAKCHECK_API_KEY?.trim() || '';
    const dehashedKey = process.env.DEHASHED_API_KEY?.trim() || ''; // format: "email:apikey"
    const intelxKey = process.env.INTELX_API_KEY?.trim() || '';
    const leakLookupKey = process.env.LEAKLOOKUP_API_KEY?.trim() || '';
    const snusbaseKey = process.env.SNUSBASE_API_KEY?.trim() || '';

    // 1. XposedOrNot (FREE — EMAIL)
    const xonPromise =
      kind === EntityKind.EMAIL
        ? fetchJsonWithStatus(
            `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(normalized)}`,
            9_000,
          )
        : Promise.resolve(null);

    // 2. LeakCheck Public API (FREE — EMAIL, USERNAME, PHONE)
    const leakCheckPromise =
      kind === EntityKind.EMAIL || kind === EntityKind.USERNAME || kind === EntityKind.PHONE
        ? fetchJsonWithStatus(
            `https://leakcheck.io/api/public?check=${encodeURIComponent(normalized)}`,
            9_000,
          )
        : Promise.resolve(null);

    // 3. Hudson Rock Cavalier Infostealers (FREE — EMAIL, USERNAME, DOMAIN)
    let hudsonUrl: string | null = null;
    if (kind === EntityKind.EMAIL) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(normalized)}`;
    } else if (kind === EntityKind.USERNAME) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-username?username=${encodeURIComponent(normalized)}`;
    } else if (kind === EntityKind.DOMAIN) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-domain?domain=${encodeURIComponent(normalized)}`;
    }
    const hudsonPromise = hudsonUrl ? fetchJsonWithStatus(hudsonUrl, 9_000) : Promise.resolve(null);

    // 4. ProxyNova COMB 3.2B+ credential pairs (FREE — EMAIL, USERNAME; passwords strictly masked)
    const combPromise =
      kind === EntityKind.EMAIL || kind === EntityKind.USERNAME
        ? fetchJsonWithStatus(
            `https://api.proxynova.com/comb?query=${encodeURIComponent(normalized)}&start=0&limit=10`,
            8_000,
          )
        : Promise.resolve(null);

    // 5. EmailRep.io public reputation & breach flags (FREE — EMAIL)
    const emailRepPromise =
      kind === EntityKind.EMAIL
        ? fetchJsonWithStatus(`https://emailrep.io/${encodeURIComponent(normalized)}`, 7_000)
        : Promise.resolve(null);

    // 6. Psbdmp.ws public Pastebin dump index (FREE — EMAIL, USERNAME, DOMAIN, PHONE)
    const psbdmpPromise = fetchJsonWithStatus(
      `https://psbdmp.ws/api/v3/search/${encodeURIComponent(normalized)}`,
      7_000,
    );

    // 7. HIBP Public Domain Breach Catalog (FREE, no key — DOMAIN)
    const hibpDomainCatalogPromise =
      kind === EntityKind.DOMAIN
        ? fetchJsonWithStatus(
            `https://haveibeenpwned.com/api/v3/breaches?domain=${encodeURIComponent(normalized)}`,
            8_000,
          )
        : Promise.resolve(null);

    // 8. GitHub Public Commit Email Exposure (FREE, no key — EMAIL)
    const ghCommitPromise =
      kind === EntityKind.EMAIL
        ? fetchJsonWithStatus(
            `https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${normalized}`)}&per_page=5`,
            7_000,
            { Accept: 'application/vnd.github.cloak-preview+json' },
          )
        : Promise.resolve(null);

    // 9. Optional HIBP Account v3 (keyed — EMAIL)
    const hibpPromise =
      kind === EntityKind.EMAIL && hibpKey
        ? fetchJsonWithStatus(
            `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(normalized)}?truncateResponse=false`,
            8_000,
            { 'hibp-api-key': hibpKey },
          )
        : Promise.resolve(null);

    // 10. Optional LeakCheck Pro v2 (keyed — EMAIL, USERNAME, PHONE, DOMAIN)
    const lcProPromise = leakCheckProKey
      ? fetchJsonWithStatus(
          `https://leakcheck.io/api/v2/query/${encodeURIComponent(normalized)}`,
          8_000,
          { 'X-API-Key': leakCheckProKey },
        )
      : Promise.resolve(null);

    // 11. Optional DeHashed (keyed "email:key" — EMAIL, USERNAME, DOMAIN, PHONE)
    const dehashedPromise =
      dehashedKey && dehashedKey.includes(':')
        ? (() => {
            const field =
              kind === EntityKind.EMAIL
                ? 'email'
                : kind === EntityKind.USERNAME
                  ? 'username'
                  : kind === EntityKind.PHONE
                    ? 'phone'
                    : 'domain';
            const basic = Buffer.from(dehashedKey).toString('base64');
            return fetchJsonWithStatus(
              `https://api.dehashed.com/search?query=${encodeURIComponent(`${field}:${normalized}`)}&size=25`,
              9_000,
              { Authorization: `Basic ${basic}` },
            );
          })()
        : Promise.resolve(null);

    // 12. Optional Intelligence X (keyed — EMAIL, USERNAME, DOMAIN, PHONE)
    const intelxPromise = intelxKey
      ? fetchJsonWithStatus(
          'https://2.intelx.io/intelligent/search',
          8_000,
          { 'x-key': intelxKey, 'Content-Type': 'application/json' },
          {
            method: 'POST',
            body: JSON.stringify({ term: normalized, maxresults: 10, media: 0, terminate: [] }),
          },
        )
      : Promise.resolve(null);

    // 13. Optional Leak-Lookup (keyed — EMAIL, USERNAME, DOMAIN)
    const leakLookupPromise =
      leakLookupKey && kind !== EntityKind.PHONE
        ? (() => {
            const type = kind === EntityKind.EMAIL ? 'email_address' : kind === EntityKind.USERNAME ? 'username' : 'domain';
            const body = new URLSearchParams({ key: leakLookupKey, type, query: normalized }).toString();
            return fetchJsonWithStatus(
              'https://leak-lookup.com/api/search',
              8_000,
              { 'Content-Type': 'application/x-www-form-urlencoded' },
              { method: 'POST', body },
            );
          })()
        : Promise.resolve(null);

    // 14. Optional Snusbase (keyed — EMAIL, USERNAME, DOMAIN)
    const snusbasePromise =
      snusbaseKey && kind !== EntityKind.PHONE
        ? (() => {
            const type = kind === EntityKind.EMAIL ? 'email' : kind === EntityKind.USERNAME ? 'username' : '_domain';
            return fetchJsonWithStatus(
              'https://api.snusbase.com/data/search',
              8_000,
              { Auth: snusbaseKey, 'Content-Type': 'application/json' },
              { method: 'POST', body: JSON.stringify({ terms: [normalized], types: [type], wildcard: false }) },
            );
          })()
        : Promise.resolve(null);

    const [
      xonRes,
      lcRes,
      hrRes,
      combRes,
      erRes,
      psbRes,
      hibpDomainRes,
      ghCommitRes,
      hibpRes,
      lcProRes,
      dhRes,
      ixRes,
      llRes,
      sbRes,
    ] = await Promise.all([
      xonPromise,
      leakCheckPromise,
      hudsonPromise,
      combPromise,
      emailRepPromise,
      psbdmpPromise,
      hibpDomainCatalogPromise,
      ghCommitPromise,
      hibpPromise,
      lcProPromise,
      dehashedPromise,
      intelxPromise,
      leakLookupPromise,
      snusbasePromise,
    ]);

    const sourcesSummary: Record<string, string> = {};
    const sourcesWithHits: string[] = [];
    const mergedMap = new Map<string, MergedBreach>();
    const allExposedFields = new Set<string>();
    const compromisedIps = new Set<string>();
    const discoveredProfiles = new Set<string>();

    const upsertBreach = (rawName: string, source: string, date?: string, fields: string[] = []) => {
      const displayName = rawName.trim();
      const key = canonicalBreachKey(displayName);
      if (!key) return;
      const existing = mergedMap.get(key);
      if (existing) {
        if (!existing.confirmed_by.includes(source)) existing.confirmed_by.push(source);
        if (!existing.date && date) existing.date = date;
        for (const f of fields) {
          const clean = f.trim();
          if (clean && !existing.exposed_data.includes(clean)) existing.exposed_data.push(clean);
        }
      } else {
        const cleanFields = Array.from(new Set(fields.map((f) => f.trim()).filter(Boolean)));
        mergedMap.set(key, {
          name: displayName,
          ...(date ? { date } : {}),
          confirmed_by: [source],
          exposed_data: cleanFields,
        });
      }
      for (const f of fields) {
        const clean = f.trim();
        if (clean) allExposedFields.add(clean);
      }
    };

    // --- 1. XposedOrNot ---
    let xonPasteCount = 0;
    if (xonRes !== null) {
      if (xonRes.status === 404) {
        sourcesSummary['XposedOrNot'] = 'clean';
      } else if (xonRes.ok && xonRes.data) {
        const siteStr = String(xonRes.data?.BreachesSummary?.site || '').trim();
        const names = siteStr ? siteStr.split(';').map((s) => s.trim()).filter(Boolean) : [];
        const details: Array<Record<string, any>> = Array.isArray(xonRes.data?.ExposedBreaches?.breaches_details)
          ? xonRes.data.ExposedBreaches.breaches_details
          : [];
        xonPasteCount = Number(xonRes.data?.PastesSummary?.cnt || 0);
        for (const d of details) {
          const fields = String(d.xposed_data || '').split(';').map((x) => x.trim()).filter(Boolean);
          if (d.breach) upsertBreach(String(d.breach), 'XposedOrNot', d.xposed_date ? String(d.xposed_date) : undefined, fields);
        }
        for (const n of names) upsertBreach(n, 'XposedOrNot');
        const hitCount = Math.max(names.length, details.length);
        if (hitCount > 0 || xonPasteCount > 0) {
          sourcesSummary['XposedOrNot'] = `hit (${hitCount} breaches${xonPasteCount > 0 ? `, ${xonPasteCount} pastes` : ''})`;
          sourcesWithHits.push('XposedOrNot');
        } else {
          sourcesSummary['XposedOrNot'] = 'clean';
        }
      } else {
        sourcesSummary['XposedOrNot'] = `unavailable (HTTP ${xonRes.status || 'timeout'})`;
      }
    }

    // --- 2. LeakCheck Public ---
    if (lcRes !== null) {
      if (lcRes.ok && lcRes.data?.success === true) {
        const found = Number(lcRes.data.found || 0);
        const lcFields: string[] = Array.isArray(lcRes.data.fields) ? lcRes.data.fields.map(String) : [];
        for (const f of lcFields) if (f.trim()) allExposedFields.add(f.trim());
        if (Array.isArray(lcRes.data.sources)) {
          for (const s of lcRes.data.sources) {
            if (s?.name) upsertBreach(String(s.name), 'LeakCheck', s.date ? String(s.date) : undefined, lcFields);
          }
        }
        if (found > 0) {
          sourcesSummary['LeakCheck'] = `hit (${found})`;
          sourcesWithHits.push('LeakCheck');
        } else {
          sourcesSummary['LeakCheck'] = 'clean';
        }
      } else {
        sourcesSummary['LeakCheck'] = lcRes.status === 429 ? 'rate_limited' : `unavailable (HTTP ${lcRes.status || 'timeout'})`;
      }
    }

    // --- 3. Hudson Rock Cavalier ---
    let stealerCount = 0;
    let domainCompromisedUsers = 0;
    let domainCompromisedEmployees = 0;
    const stealerDetails: Array<Record<string, any>> = [];
    if (hrRes !== null) {
      if (hrRes.ok && hrRes.data) {
        if (Array.isArray(hrRes.data.stealers) && hrRes.data.stealers.length > 0) {
          stealerCount = hrRes.data.stealers.length;
          sourcesSummary['Hudson Rock'] = `hit (${stealerCount} stealer logs)`;
          sourcesWithHits.push('Hudson Rock');
          allExposedFields.add('infostealer_credentials');
          for (const st of hrRes.data.stealers.slice(0, 8)) {
            if (typeof st.ip === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(st.ip.trim())) {
              compromisedIps.add(st.ip.trim());
            }
            stealerDetails.push({
              date_compromised: st.date_compromised,
              os: st.operating_system,
              computer_name: st.computer_name,
              ip: st.ip,
              antiviruses: Array.isArray(st.antiviruses) ? st.antiviruses.slice(0, 4) : [],
            });
          }
        } else if (kind === EntityKind.DOMAIN) {
          domainCompromisedUsers = Number(hrRes.data.total_user_services || hrRes.data.users || 0);
          domainCompromisedEmployees = Number(hrRes.data.total_corporate_services || hrRes.data.employees || 0);
          if (domainCompromisedUsers > 0 || domainCompromisedEmployees > 0) {
            sourcesSummary['Hudson Rock'] = `hit (${domainCompromisedEmployees} emp / ${domainCompromisedUsers} users)`;
            sourcesWithHits.push('Hudson Rock');
          } else {
            sourcesSummary['Hudson Rock'] = 'clean';
          }
        } else {
          sourcesSummary['Hudson Rock'] = 'clean';
        }
      } else {
        sourcesSummary['Hudson Rock'] = hrRes.status === 404 ? 'clean' : `unavailable (HTTP ${hrRes.status || 'timeout'})`;
      }
    }

    // --- 4. ProxyNova COMB (strictly masked) ---
    let combCount = 0;
    const combMaskedAccounts: string[] = [];
    if (combRes !== null) {
      if (combRes.ok && combRes.data) {
        combCount = Number(combRes.data.count || 0);
        if (combCount > 0) {
          sourcesSummary['ProxyNova COMB'] = `hit (${combCount} sightings)`;
          sourcesWithHits.push('ProxyNova COMB');
          allExposedFields.add('password_in_comb');
          if (Array.isArray(combRes.data.lines)) {
            for (const line of combRes.data.lines.slice(0, 8)) {
              if (typeof line !== 'string') continue;
              const colonIdx = line.indexOf(':');
              const identity = colonIdx > 0 ? line.slice(0, colonIdx).trim() : line.trim();
              if (identity) combMaskedAccounts.push(`${identity}:••••••••`);
            }
          }
        } else {
          sourcesSummary['ProxyNova COMB'] = 'clean';
        }
      } else {
        sourcesSummary['ProxyNova COMB'] = `unavailable (HTTP ${combRes.status || 'timeout'})`;
      }
    }

    // --- 5. EmailRep.io ---
    let emailRepSummary: Record<string, any> | undefined;
    if (erRes !== null) {
      if (erRes.ok && erRes.data && typeof erRes.data === 'object') {
        const det = erRes.data.details || {};
        const leaked = Boolean(det.credentials_leaked || det.data_breach);
        if (Array.isArray(det.profiles)) {
          for (const p of det.profiles) if (typeof p === 'string') discoveredProfiles.add(p);
        }
        emailRepSummary = {
          reputation: erRes.data.reputation,
          suspicious: Boolean(erRes.data.suspicious),
          references: erRes.data.references,
          credentials_leaked: Boolean(det.credentials_leaked),
          data_breach: Boolean(det.data_breach),
          malicious_activity: Boolean(det.malicious_activity),
          profiles: Array.from(discoveredProfiles),
        };
        if (leaked) {
          sourcesSummary['EmailRep.io'] = 'hit (breach/credentials_leaked)';
          sourcesWithHits.push('EmailRep.io');
          if (det.credentials_leaked) allExposedFields.add('credentials_leaked');
        } else {
          sourcesSummary['EmailRep.io'] = `clean (rep: ${erRes.data.reputation || 'none'})`;
        }
      } else {
        sourcesSummary['EmailRep.io'] = erRes.status === 429 ? 'rate_limited' : `unavailable (HTTP ${erRes.status || 'timeout'})`;
      }
    }

    // --- 6. Psbdmp.ws Pastebin Dumps ---
    const pasteDumps: Array<{ id: string; time?: string; url: string }> = [];
    if (psbRes.ok && psbRes.data) {
      const items: Array<Record<string, any>> = Array.isArray(psbRes.data)
        ? psbRes.data
        : Array.isArray(psbRes.data.data)
          ? psbRes.data.data
          : [];
      for (const item of items.slice(0, 12)) {
        if (item?.id) {
          pasteDumps.push({
            id: String(item.id),
            time: item.time ? String(item.time) : undefined,
            url: `https://pastebin.com/${encodeURIComponent(String(item.id))}`,
          });
        }
      }
      if (pasteDumps.length > 0) {
        sourcesSummary['Psbdmp Pastes'] = `hit (${pasteDumps.length} pastes)`;
        sourcesWithHits.push('Psbdmp Pastes');
        allExposedFields.add('pastebin_dump');
      } else {
        sourcesSummary['Psbdmp Pastes'] = 'clean';
      }
    } else {
      sourcesSummary['Psbdmp Pastes'] = `unavailable (HTTP ${psbRes.status || 'timeout'})`;
    }

    // --- 7. HIBP Public Domain Breach Catalog (FREE) ---
    if (hibpDomainRes !== null) {
      if (hibpDomainRes.ok && Array.isArray(hibpDomainRes.data)) {
        for (const b of hibpDomainRes.data) {
          const classes: string[] = Array.isArray(b.DataClasses) ? b.DataClasses.map(String) : [];
          if (b.Name) upsertBreach(String(b.Name), 'HIBP Catalog', b.BreachDate ? String(b.BreachDate) : undefined, classes);
        }
        if (hibpDomainRes.data.length > 0) {
          sourcesSummary['HIBP Domain Catalog'] = `hit (${hibpDomainRes.data.length})`;
          sourcesWithHits.push('HIBP Domain Catalog');
        } else {
          sourcesSummary['HIBP Domain Catalog'] = 'clean';
        }
      } else {
        sourcesSummary['HIBP Domain Catalog'] = `unavailable (HTTP ${hibpDomainRes.status || 'timeout'})`;
      }
    }

    // --- 8. GitHub Public Commit Email Exposure (FREE) ---
    let githubCommitsExposed = 0;
    const githubCommitRepos: string[] = [];
    if (ghCommitRes !== null) {
      if (ghCommitRes.ok && ghCommitRes.data) {
        githubCommitsExposed = Number(ghCommitRes.data.total_count || 0);
        if (Array.isArray(ghCommitRes.data.items)) {
          for (const it of ghCommitRes.data.items.slice(0, 5)) {
            const repo = it?.repository?.full_name;
            if (repo && !githubCommitRepos.includes(repo)) githubCommitRepos.push(repo);
          }
        }
        if (githubCommitsExposed > 0) {
          sourcesSummary['GitHub Commits'] = `hit (${githubCommitsExposed} commits)`;
          sourcesWithHits.push('GitHub Commits');
          allExposedFields.add('github_public_commits');
        } else {
          sourcesSummary['GitHub Commits'] = 'clean';
        }
      } else {
        sourcesSummary['GitHub Commits'] = ghCommitRes.status === 403 ? 'rate_limited' : `unavailable (HTTP ${ghCommitRes.status || 'timeout'})`;
      }
    }

    // --- 9. Optional HIBP v3 ---
    if (hibpRes !== null) {
      if (hibpRes.status === 404) {
        sourcesSummary['HIBP'] = 'clean';
      } else if (hibpRes.ok && Array.isArray(hibpRes.data)) {
        for (const b of hibpRes.data) {
          const classes: string[] = Array.isArray(b.DataClasses) ? b.DataClasses.map(String) : [];
          if (b.Name) upsertBreach(String(b.Name), 'HIBP', b.BreachDate ? String(b.BreachDate) : undefined, classes);
        }
        if (hibpRes.data.length > 0) {
          sourcesSummary['HIBP'] = `hit (${hibpRes.data.length})`;
          sourcesWithHits.push('HIBP');
        } else {
          sourcesSummary['HIBP'] = 'clean';
        }
      } else {
        sourcesSummary['HIBP'] = `unavailable (HTTP ${hibpRes.status || 'timeout'})`;
      }
    }

    // --- 10. Optional LeakCheck Pro v2 ---
    if (lcProRes !== null) {
      if (lcProRes.ok && lcProRes.data?.success === true && Array.isArray(lcProRes.data.result)) {
        const resArr = lcProRes.data.result as Array<Record<string, any>>;
        for (const r of resArr.slice(0, 30)) {
          const srcName = r?.source?.name || r?.source || 'LeakCheck Pro';
          const fields = Array.isArray(r?.fields) ? r.fields.map(String) : [];
          upsertBreach(String(srcName), 'LeakCheck Pro', r?.source?.breach_date ? String(r.source.breach_date) : undefined, fields);
        }
        if (resArr.length > 0) {
          sourcesSummary['LeakCheck Pro'] = `hit (${resArr.length})`;
          sourcesWithHits.push('LeakCheck Pro');
        } else {
          sourcesSummary['LeakCheck Pro'] = 'clean';
        }
      } else {
        sourcesSummary['LeakCheck Pro'] = `unavailable (HTTP ${lcProRes.status || 'timeout'})`;
      }
    }

    // --- 11. Optional DeHashed ---
    if (dhRes !== null) {
      if (dhRes.ok && dhRes.data && Array.isArray(dhRes.data.entries)) {
        const entries = dhRes.data.entries as Array<Record<string, any>>;
        for (const e of entries.slice(0, 30)) {
          const dbName = String(e.database_name || 'DeHashed');
          const fields = [
            e.email ? 'email' : '',
            e.username ? 'username' : '',
            e.password || e.hashed_password ? 'password' : '',
            e.phone ? 'phone' : '',
            e.ip_address ? 'ip' : '',
          ].filter(Boolean);
          if (typeof e.ip_address === 'string' && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(e.ip_address)) {
            compromisedIps.add(e.ip_address);
          }
          upsertBreach(dbName, 'DeHashed', undefined, fields);
        }
        if (entries.length > 0) {
          sourcesSummary['DeHashed'] = `hit (${dhRes.data.total || entries.length})`;
          sourcesWithHits.push('DeHashed');
        } else {
          sourcesSummary['DeHashed'] = 'clean';
        }
      } else {
        sourcesSummary['DeHashed'] = `unavailable (HTTP ${dhRes.status || 'timeout'})`;
      }
    }

    // --- 12. Optional IntelX ---
    if (ixRes !== null) {
      if (ixRes.ok && ixRes.data?.id) {
        sourcesSummary['IntelX'] = `queued (search_id=${String(ixRes.data.id).slice(0, 12)})`;
      } else {
        sourcesSummary['IntelX'] = `unavailable (HTTP ${ixRes.status || 'timeout'})`;
      }
    }

    // --- 13. Optional Leak-Lookup ---
    if (llRes !== null) {
      if (llRes.ok && llRes.data && llRes.data.error === 'false' && llRes.data.message && typeof llRes.data.message === 'object') {
        const dbNames = Object.keys(llRes.data.message);
        for (const db of dbNames.slice(0, 30)) upsertBreach(db, 'Leak-Lookup');
        if (dbNames.length > 0) {
          sourcesSummary['Leak-Lookup'] = `hit (${dbNames.length})`;
          sourcesWithHits.push('Leak-Lookup');
        } else {
          sourcesSummary['Leak-Lookup'] = 'clean';
        }
      } else {
        sourcesSummary['Leak-Lookup'] = `unavailable (HTTP ${llRes.status || 'timeout'})`;
      }
    }

    // --- 14. Optional Snusbase ---
    if (sbRes !== null) {
      if (sbRes.ok && sbRes.data && sbRes.data.results && typeof sbRes.data.results === 'object') {
        const dbNames = Object.keys(sbRes.data.results);
        for (const db of dbNames.slice(0, 30)) upsertBreach(db, 'Snusbase');
        if (dbNames.length > 0) {
          sourcesSummary['Snusbase'] = `hit (${dbNames.length})`;
          sourcesWithHits.push('Snusbase');
        } else {
          sourcesSummary['Snusbase'] = 'clean';
        }
      } else {
        sourcesSummary['Snusbase'] = `unavailable (HTTP ${sbRes.status || 'timeout'})`;
      }
    }

    // Sort deduplicated breach catalog: multi-source corroborated first, then newest date
    const breachCatalog = Array.from(mergedMap.values())
      .sort((a, b) => {
        if (b.confirmed_by.length !== a.confirmed_by.length) {
          return b.confirmed_by.length - a.confirmed_by.length;
        }
        return (b.date || '').localeCompare(a.date || '');
      })
      .slice(0, 50);

    const corroboratedBreaches = breachCatalog
      .filter((b) => b.confirmed_by.length >= 2)
      .map((b) => `${b.name} (${b.confirmed_by.join(' + ')})`);

    const exposed =
      breachCatalog.length > 0 ||
      stealerCount > 0 ||
      combCount > 0 ||
      pasteDumps.length > 0 ||
      xonPasteCount > 0 ||
      githubCommitsExposed > 0 ||
      domainCompromisedEmployees > 0 ||
      domainCompromisedUsers > 0 ||
      Boolean(emailRepSummary?.credentials_leaked || emailRepSummary?.data_breach);

    const riskSignals: Array<{ type: string; severity: 'INFO' | 'MEDIUM' | 'HIGH' | 'CRITICAL'; score: number; description: string }> = [];
    if (stealerCount > 0) {
      riskSignals.push({
        type: 'infostealer_compromise',
        severity: 'CRITICAL',
        score: 10,
        description: `Hudson Rock: ${normalized} найден в ${stealerCount} логах инфостилеров`,
      });
    }
    if (breachCatalog.length > 0 || combCount > 0 || pasteDumps.length > 0) {
      riskSignals.push({
        type: 'multi_db_breach_exposure',
        severity: breachCatalog.length >= 5 || combCount > 0 || corroboratedBreaches.length > 0 ? 'HIGH' : 'MEDIUM',
        score: Math.min(10, 4 + breachCatalog.length + (combCount > 0 ? 2 : 0) + (pasteDumps.length > 0 ? 1 : 0)),
        description: `База утечек (${sourcesWithHits.join(', ')}): ${breachCatalog.length} уник. баз${corroboratedBreaches.length > 0 ? ` (${corroboratedBreaches.length} подтверждены 2+ источниками)` : ''}${combCount > 0 ? `, COMB: ${combCount}` : ''}${pasteDumps.length > 0 ? `, Pastes: ${pasteDumps.length}` : ''}`,
      });
    }
    if (domainCompromisedEmployees > 0 || domainCompromisedUsers > 0) {
      riskSignals.push({
        type: 'domain_stealer_exposure',
        severity: domainCompromisedEmployees > 0 ? 'HIGH' : 'MEDIUM',
        score: domainCompromisedEmployees > 0 ? 8 : 5,
        description: `Hudson Rock (${normalized}): ${domainCompromisedEmployees} корп. и ${domainCompromisedUsers} польз. инфостилер-записей`,
      });
    }

    return {
      data: {
        query: normalized,
        entity_kind: kind,
        exposed,
        databases_checked: Object.keys(sourcesSummary).length,
        databases_with_hits: sourcesWithHits.length,
        sources_summary: sourcesSummary,
        unique_breaches_count: breachCatalog.length,
        confirmed_by_multiple_dbs: corroboratedBreaches,
        exposed_fields: Array.from(allExposedFields).slice(0, 25),
        breach_catalog: breachCatalog,
        hudsonrock_stealers: stealerCount,
        ...(stealerDetails.length > 0 ? { stealer_infections: stealerDetails } : {}),
        ...(compromisedIps.size > 0 ? { compromised_ips: Array.from(compromisedIps) } : {}),
        ...(kind === EntityKind.DOMAIN
          ? {
              hudsonrock_domain_employees: domainCompromisedEmployees,
              hudsonrock_domain_users: domainCompromisedUsers,
            }
          : {}),
        comb_exposure_count: combCount,
        ...(combMaskedAccounts.length > 0 ? { comb_masked_sightings: combMaskedAccounts } : {}),
        paste_dumps_count: pasteDumps.length + xonPasteCount,
        ...(pasteDumps.length > 0 ? { paste_dumps: pasteDumps } : {}),
        ...(githubCommitsExposed > 0 ? { github_commits_exposed: githubCommitsExposed, github_commit_repos: githubCommitRepos } : {}),
        ...(emailRepSummary ? { emailrep: emailRepSummary } : {}),
        manual_pivot_links: {
          intelx: `https://intelx.io/?s=${encodeURIComponent(normalized)}`,
          epieos: kind === EntityKind.EMAIL ? `https://epieos.com/?q=${encodeURIComponent(normalized)}&t=email` : undefined,
          hibp: kind === EntityKind.EMAIL ? `https://haveibeenpwned.com/account/${encodeURIComponent(normalized)}` : undefined,
          dehashed: `https://dehashed.com/search?query=${encodeURIComponent(normalized)}`,
          snusbase: `https://snusbase.com/`,
          leakcheck: `https://leakcheck.io/`,
        },
      },
      relatedEntities: Array.from(compromisedIps).slice(0, 5).map((ip) => ({
        kind: EntityKind.IP,
        value: ip,
        relation: 'breach_stealer_ip',
        confidence: 0.9,
      })),
      riskSignals,
    };
  }
}
