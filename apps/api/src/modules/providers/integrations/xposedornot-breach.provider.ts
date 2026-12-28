import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

export class XposedOrNotProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'xposedornot-breach',
    displayName: 'XposedOrNot — Утечки и компрометация Email',
    description: 'Free data-breach analytics for emails: exposed services, leaked data types (passwords/phones/IPs), breach years & paste exposures',
    supports: [EntityKind.EMAIL],
    requiresApiKey: false,
    freeTier: 'Free public API (no API key)',
    homepage: 'https://xposedornot.com',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const email = ctx.value.trim().toLowerCase();
    if (!email.includes('@')) {
      return { data: { email, error: 'Invalid email address' } };
    }

    const headers = {
      'User-Agent': '0xDash-OSINT/1.0',
      Accept: 'application/json',
    };

    const analyticsRes = await fetch(
      `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`,
      { signal: AbortSignal.timeout(10_000), headers },
    );

    if (analyticsRes.status === 404) {
      return {
        data: {
          email,
          exposed: false,
          breach_count: 0,
          breaches: [],
          message: 'No breaches found in XposedOrNot database',
        },
      };
    }

    if (!analyticsRes.ok) {
      // Fallback to lightweight check-email endpoint
      const checkRes = await fetch(
        `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`,
        { signal: AbortSignal.timeout(8_000), headers },
      );
      if (checkRes.status === 404) {
        return {
          data: { email, exposed: false, breach_count: 0, breaches: [] },
        };
      }
      if (!checkRes.ok) {
        throw new Error(`XposedOrNot returned HTTP ${checkRes.status}`);
      }
      const fallbackJson = (await checkRes.json()) as { breaches?: string[][]; Error?: string };
      if (fallbackJson.Error) {
        return { data: { email, exposed: false, breach_count: 0, breaches: [] } };
      }
      const flat = Array.isArray(fallbackJson.breaches?.[0]) ? fallbackJson.breaches[0] : [];
      return {
        data: {
          email,
          exposed: flat.length > 0,
          breach_count: flat.length,
          breaches: flat.slice(0, 40),
        },
        riskSignals: flat.length > 0
          ? [{
              type: 'email_data_breach',
              severity: flat.length >= 5 ? ('HIGH' as const) : ('MEDIUM' as const),
              score: Math.min(10, 3 + flat.length),
              description: `Email ${email} appeared in ${flat.length} breach(es): ${flat.slice(0, 6).join(', ')}`,
            }]
          : [],
      };
    }

    const payload = (await analyticsRes.json()) as Record<string, any>;
    const summarySite = String(payload?.BreachesSummary?.site || '').trim();
    const breachNames = summarySite
      ? summarySite.split(';').map((s) => s.trim()).filter(Boolean)
      : [];

    const detailsRaw: Array<Record<string, any>> = Array.isArray(payload?.ExposedBreaches?.breaches_details)
      ? payload.ExposedBreaches.breaches_details
      : [];

    const exposedDataTypes = new Set<string>();
    const breachDomains: string[] = [];
    const detailedBreaches = detailsRaw.slice(0, 25).map((b) => {
      const xposedData = String(b.xposed_data || '');
      for (const item of xposedData.split(';')) {
        const clean = item.trim();
        if (clean) exposedDataTypes.add(clean);
      }
      if (typeof b.domain === 'string' && b.domain.includes('.')) {
        breachDomains.push(b.domain.toLowerCase());
      }
      return {
        breach: b.breach,
        domain: b.domain,
        industry: b.industry,
        year: b.xposed_date,
        records: b.xposed_records,
        password_risk: b.password_risk,
        exposed_data: xposedData,
      };
    });

    const riskMetric = Array.isArray(payload?.BreachMetrics?.risk)
      ? payload.BreachMetrics.risk[0]
      : null;
    const pasteCount = Number(payload?.PastesSummary?.cnt || 0);
    const totalCount = Math.max(breachNames.length, detailedBreaches.length);

    if (totalCount === 0 && pasteCount === 0) {
      return {
        data: {
          email,
          exposed: false,
          breach_count: 0,
          paste_count: 0,
          breaches: [],
        },
      };
    }

    const exposedList = Array.from(exposedDataTypes);
    const hasPasswords = exposedList.some((d) => /pass/i.test(d));
    const hasPhones = exposedList.some((d) => /phone|mobile/i.test(d));

    const riskSignals: Array<{ type: string; severity: 'MEDIUM' | 'HIGH' | 'CRITICAL'; score: number; description: string }> = [
      {
        type: 'email_data_breach',
        severity: totalCount >= 6 || hasPasswords ? 'HIGH' : 'MEDIUM',
        score: Math.min(10, 4 + Math.min(6, totalCount)),
        description: `XposedOrNot: ${email} exposed in ${totalCount} breach(es)${pasteCount > 0 ? ` + ${pasteCount} paste(s)` : ''}${exposedList.length > 0 ? ` [${exposedList.slice(0, 5).join(', ')}]` : ''}`,
      },
    ];

    if (hasPhones) {
      riskSignals.push({
        type: 'phone_exposed_in_breach',
        severity: 'MEDIUM',
        score: 5,
        description: `Breach metadata indicates a phone number was exposed alongside ${email}`,
      });
    }

    return {
      data: {
        email,
        exposed: true,
        breach_count: totalCount,
        paste_count: pasteCount,
        risk_label: riskMetric?.risk_label || (hasPasswords ? 'High' : 'Medium'),
        risk_score: riskMetric?.risk_score ?? undefined,
        exposed_data_types: exposedList,
        breaches: breachNames.length > 0 ? breachNames.slice(0, 40) : detailedBreaches.map((b) => b.breach),
        breach_details: detailedBreaches,
      },
      riskSignals,
    };
  }
}
