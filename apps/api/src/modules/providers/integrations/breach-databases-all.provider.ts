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
): Promise<{ ok: boolean; status: number; data: any | null }> {
  try {
    const res = await fetch(url, {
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
    displayName: 'База утечек (XposedOrNot + LeakCheck + HudsonRock + COMB + EmailRep + Psbdmp)',
    description: 'One-click parallel breach, paste & infostealer aggregator across 6 free databases (+ HIBP if configured) with cross-source deduplication and corroboration',
    supports: [EntityKind.EMAIL, EntityKind.USERNAME, EntityKind.DOMAIN, EntityKind.PHONE],
    requiresApiKey: false,
    freeTier: '100% Free 6-database breach aggregator (no API key)',
    homepage: 'https://xposedornot.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const kind = ctx.entityKind;
    const normalized = kind === EntityKind.EMAIL || kind === EntityKind.DOMAIN ? raw.toLowerCase() : raw;
    const hibpKey = process.env.HIBP_API_KEY?.trim() || '';

    // 1. XposedOrNot (EMAIL)
    const xonPromise =
      kind === EntityKind.EMAIL
        ? fetchJsonWithStatus(
            `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(normalized)}`,
            9_000,
          )
        : Promise.resolve(null);

    // 2. LeakCheck Public API (EMAIL, USERNAME, PHONE)
    const leakCheckPromise =
      kind === EntityKind.EMAIL || kind === EntityKind.USERNAME || kind === EntityKind.PHONE
        ? fetchJsonWithStatus(
            `https://leakcheck.io/api/public?check=${encodeURIComponent(normalized)}`,
            9_000,
          )
        : Promise.resolve(null);

    // 3. Hudson Rock Cavalier Infostealers (EMAIL, USERNAME, DOMAIN)
    let hudsonUrl: string | null = null;
    if (kind === EntityKind.EMAIL) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodeURIComponent(normalized)}`;
    } else if (kind === EntityKind.USERNAME) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-username?username=${encodeURIComponent(normalized)}`;
    } else if (kind === EntityKind.DOMAIN) {
      hudsonUrl = `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-domain?domain=${encodeURIComponent(normalized)}`;
    }
    const hudsonPromise = hudsonUrl ? fetchJsonWithStatus(hudsonUrl, 9_000) : Promise.resolve(null);

    // 4. ProxyNova COMB 3.2B+ credential pairs (EMAIL, USERNAME — passwords strictly masked)
    const combPromise =
      kind === EntityKind.EMAIL || kind === EntityKind.USERNAME
        ? fetchJsonWithStatus(
            `https://api.proxynova.com/comb?query=${encodeURIComponent(normalized)}&start=0&limit=10`,
            8_000,
          )
        : Promise.resolve(null);

    // 5. EmailRep.io public reputation & breach/leak flags (EMAIL)
    const emailRepPromise =
      kind === EntityKind.EMAIL
        ? fetchJsonWithStatus(`https://emailrep.io/${encodeURIComponent(normalized)}`, 7_000)
        : Promise.resolve(null);

    // 6. Psbdmp.ws public Pastebin dump index (EMAIL, USERNAME, DOMAIN, PHONE)
    const psbdmpPromise = fetchJsonWithStatus(
      `https://psbdmp.ws/api/v3/search/${encodeURIComponent(normalized)}`,
      7_000,
    );

    // 7. Optional Have I Been Pwned (EMAIL, if HIBP_API_KEY is configured)
    const hibpPromise =
      kind === EntityKind.EMAIL && hibpKey
        ? fetchJsonWithStatus(
            `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(normalized)}?truncateResponse=false`,
            8_000,
            { 'hibp-api-key': hibpKey },
          )
        : Promise.resolve(null);

    const [xonRes, lcRes, hrRes, combRes, erRes, psbRes, hibpRes] = await Promise.all([
      xonPromise,
      leakCheckPromise,
      hudsonPromise,
      combPromise,
      emailRepPromise,
      psbdmpPromise,
      hibpPromise,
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

    // --- 1. Parse XposedOrNot ---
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

    // --- 2. Parse LeakCheck Public ---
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

    // --- 3. Parse Hudson Rock Cavalier ---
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

    // --- 4. Parse ProxyNova COMB (strictly masked) ---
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

    // --- 5. Parse EmailRep.io ---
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

    // --- 6. Parse Psbdmp.ws Pastebin Dumps ---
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

    // --- 7. Parse optional HIBP ---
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
        description: `Базы утечек (${sourcesWithHits.join(', ')}): ${breachCatalog.length} уник. баз${corroboratedBreaches.length > 0 ? ` (${corroboratedBreaches.length} подтверждены несколькими источниками)` : ''}${combCount > 0 ? `, COMB: ${combCount}` : ''}${pasteDumps.length > 0 ? `, Pastes: ${pasteDumps.length}` : ''}`,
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
        ...(emailRepSummary ? { emailrep: emailRepSummary } : {}),
        manual_pivot_links: {
          intelx: `https://intelx.io/?s=${encodeURIComponent(normalized)}`,
          epieos: kind === EntityKind.EMAIL ? `https://epieos.com/?q=${encodeURIComponent(normalized)}&t=email` : undefined,
          hibp: kind === EntityKind.EMAIL ? `https://haveibeenpwned.com/account/${encodeURIComponent(normalized)}` : undefined,
          dehashed: `https://dehashed.com/search?query=${encodeURIComponent(normalized)}`,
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
