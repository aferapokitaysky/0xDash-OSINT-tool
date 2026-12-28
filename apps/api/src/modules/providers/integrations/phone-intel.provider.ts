import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

interface CountryMeta {
  country: string;
  iso: string;
  region: string;
  timezone: string;
  expectedDigits: [number, number];
}

const COUNTRY_CODES: Record<string, CountryMeta> = {
  '1': { country: 'United States / Canada', iso: 'US/CA', region: 'North America', timezone: 'UTC-8..UTC-5', expectedDigits: [11, 11] },
  '7': { country: 'Russia / Kazakhstan', iso: 'RU/KZ', region: 'Eurasia', timezone: 'UTC+3..UTC+12', expectedDigits: [11, 11] },
  '20': { country: 'Egypt', iso: 'EG', region: 'Africa', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '30': { country: 'Greece', iso: 'GR', region: 'Europe', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '31': { country: 'Netherlands', iso: 'NL', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '32': { country: 'Belgium', iso: 'BE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '33': { country: 'France', iso: 'FR', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '34': { country: 'Spain', iso: 'ES', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '36': { country: 'Hungary', iso: 'HU', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '39': { country: 'Italy', iso: 'IT', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 12] },
  '40': { country: 'Romania', iso: 'RO', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '41': { country: 'Switzerland', iso: 'CH', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '43': { country: 'Austria', iso: 'AT', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 13] },
  '44': { country: 'United Kingdom', iso: 'GB', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '45': { country: 'Denmark', iso: 'DK', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 10] },
  '46': { country: 'Sweden', iso: 'SE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 11] },
  '47': { country: 'Norway', iso: 'NO', region: 'Europe', timezone: 'UTC+1', expectedDigits: [10, 10] },
  '48': { country: 'Poland', iso: 'PL', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 11] },
  '49': { country: 'Germany', iso: 'DE', region: 'Europe', timezone: 'UTC+1', expectedDigits: [11, 13] },
  '55': { country: 'Brazil', iso: 'BR', region: 'South America', timezone: 'UTC-3', expectedDigits: [12, 13] },
  '61': { country: 'Australia', iso: 'AU', region: 'Oceania', timezone: 'UTC+8..UTC+10', expectedDigits: [11, 11] },
  '65': { country: 'Singapore', iso: 'SG', region: 'Asia', timezone: 'UTC+8', expectedDigits: [10, 10] },
  '81': { country: 'Japan', iso: 'JP', region: 'Asia', timezone: 'UTC+9', expectedDigits: [11, 12] },
  '82': { country: 'South Korea', iso: 'KR', region: 'Asia', timezone: 'UTC+9', expectedDigits: [11, 12] },
  '86': { country: 'China', iso: 'CN', region: 'Asia', timezone: 'UTC+8', expectedDigits: [13, 13] },
  '90': { country: 'Turkey', iso: 'TR', region: 'Eurasia', timezone: 'UTC+3', expectedDigits: [12, 12] },
  '91': { country: 'India', iso: 'IN', region: 'Asia', timezone: 'UTC+5:30', expectedDigits: [12, 12] },
  '351': { country: 'Portugal', iso: 'PT', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '353': { country: 'Ireland', iso: 'IE', region: 'Europe', timezone: 'UTC+0', expectedDigits: [12, 12] },
  '357': { country: 'Cyprus', iso: 'CY', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '358': { country: 'Finland', iso: 'FI', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '359': { country: 'Bulgaria', iso: 'BG', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '370': { country: 'Lithuania', iso: 'LT', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '371': { country: 'Latvia', iso: 'LV', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '372': { country: 'Estonia', iso: 'EE', region: 'Europe', timezone: 'UTC+2', expectedDigits: [10, 11] },
  '373': { country: 'Moldova', iso: 'MD', region: 'Europe', timezone: 'UTC+2', expectedDigits: [11, 11] },
  '374': { country: 'Armenia', iso: 'AM', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [11, 11] },
  '375': { country: 'Belarus', iso: 'BY', region: 'Europe', timezone: 'UTC+3', expectedDigits: [12, 12] },
  '380': { country: 'Ukraine', iso: 'UA', region: 'Europe', timezone: 'UTC+2', expectedDigits: [12, 12] },
  '420': { country: 'Czech Republic', iso: 'CZ', region: 'Europe', timezone: 'UTC+1', expectedDigits: [12, 12] },
  '421': { country: 'Slovakia', iso: 'SK', region: 'Europe', timezone: 'UTC+1', expectedDigits: [12, 12] },
  '971': { country: 'United Arab Emirates', iso: 'AE', region: 'Middle East', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '972': { country: 'Israel', iso: 'IL', region: 'Middle East', timezone: 'UTC+2', expectedDigits: [11, 12] },
  '994': { country: 'Azerbaijan', iso: 'AZ', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '995': { country: 'Georgia', iso: 'GE', region: 'Caucasus', timezone: 'UTC+4', expectedDigits: [12, 12] },
  '998': { country: 'Uzbekistan', iso: 'UZ', region: 'Central Asia', timezone: 'UTC+5', expectedDigits: [12, 12] },
};

interface CarrierMatch {
  carrier: string;
  lineType: 'MOBILE' | 'LANDLINE' | 'VOIP' | 'TOLL_FREE' | 'UNKNOWN';
  cityOrRegion?: string;
}

function detectCarrierAndLineType(dialCode: string, national: string): CarrierMatch {
  // Ukraine (+380)
  if (dialCode === '380') {
    const ndc = national.slice(0, 2);
    const uaMobile: Record<string, string> = {
      '39': 'Kyivstar (Golden Telecom)',
      '67': 'Kyivstar',
      '68': 'Kyivstar',
      '77': 'Kyivstar',
      '96': 'Kyivstar',
      '97': 'Kyivstar',
      '98': 'Kyivstar',
      '50': 'Vodafone Ukraine',
      '66': 'Vodafone Ukraine',
      '75': 'Vodafone Ukraine',
      '95': 'Vodafone Ukraine',
      '99': 'Vodafone Ukraine',
      '63': 'lifecell',
      '73': 'lifecell',
      '93': 'lifecell',
      '91': 'TriMob (3Mob)',
      '92': 'PEOPLEnet',
      '94': 'Intertelecom',
    };
    if (uaMobile[ndc]) return { carrier: uaMobile[ndc], lineType: 'MOBILE' };
    if (ndc === '89') return { carrier: 'Ukraine SIP / VoIP', lineType: 'VOIP' };
    if (ndc === '80') return { carrier: 'Ukraine Toll-Free (0-800)', lineType: 'TOLL_FREE' };
    const uaCities: Record<string, string> = {
      '44': 'Kyiv', '48': 'Odesa', '56': 'Dnipro', '57': 'Kharkiv', '32': 'Lviv', '61': 'Zaporizhzhia',
    };
    if (uaCities[ndc]) return { carrier: 'Ukrtelecom / Fixed', lineType: 'LANDLINE', cityOrRegion: uaCities[ndc] };
  }

  // Russia & Kazakhstan (+7)
  if (dialCode === '7') {
    const ndc = national.slice(0, 3);
    if (/^(700|701|702|705|706|707|708|747|771|775|776|777|778)$/.test(ndc)) {
      const kzOp = /^(701|702|775|778)$/.test(ndc)
        ? 'Kcell / Activ (KZ)'
        : /^(705|771|776|777)$/.test(ndc)
          ? 'Beeline Kazakhstan'
          : 'Tele2 / Altel (KZ)';
      return { carrier: kzOp, lineType: 'MOBILE', cityOrRegion: 'Kazakhstan' };
    }
    if (/^(910|911|912|913|914|915|916|917|918|919|980|981|982|983|984|985|986|987|988|989)$/.test(ndc)) {
      return { carrier: 'MTS', lineType: 'MOBILE' };
    }
    if (/^(920|921|922|923|924|925|926|927|928|929|930|931|932|933|934|936|937|938|939|999)$/.test(ndc)) {
      return { carrier: ndc === '999' ? 'MegaFon / Yota' : 'MegaFon', lineType: 'MOBILE' };
    }
    if (/^(903|905|906|909|960|961|962|963|964|965|966|967|968|969)$/.test(ndc)) {
      return { carrier: 'Beeline', lineType: 'MOBILE' };
    }
    if (/^(900|901|902|904|908|950|951|952|953|958|977|991|992|993|994|995|996)$/.test(ndc)) {
      return { carrier: 'Tele2 / Rostelecom', lineType: 'MOBILE' };
    }
    if (ndc === '800') return { carrier: 'Toll-Free (8-800)', lineType: 'TOLL_FREE' };
    if (/^(495|499|812)$/.test(ndc)) {
      return { carrier: 'Fixed Line', lineType: 'LANDLINE', cityOrRegion: ndc === '812' ? 'Saint Petersburg' : 'Moscow' };
    }
  }

  // Belarus (+375)
  if (dialCode === '375') {
    const ndc = national.slice(0, 2);
    if (ndc === '29' || ndc === '44') return { carrier: 'A1 / MTS Belarus', lineType: 'MOBILE' };
    if (ndc === '33') return { carrier: 'MTS Belarus', lineType: 'MOBILE' };
    if (ndc === '25') return { carrier: 'life:) Belarus', lineType: 'MOBILE' };
  }

  // Poland (+48)
  if (dialCode === '48') {
    const p2 = national.slice(0, 2);
    if (/^(50|51|53|57|60|66|69|72|73|78|79|88)$/.test(p2)) {
      return { carrier: 'Polish Mobile Network (Orange/Play/Plus/T-Mobile)', lineType: 'MOBILE' };
    }
    if (p2 === '22') return { carrier: 'Fixed Line', lineType: 'LANDLINE', cityOrRegion: 'Warsaw' };
  }

  // Germany (+49)
  if (dialCode === '49') {
    if (/^(151|160|170|171|175)/.test(national)) return { carrier: 'Telekom Deutschland', lineType: 'MOBILE' };
    if (/^(152|162|172|173|174)/.test(national)) return { carrier: 'Vodafone Germany', lineType: 'MOBILE' };
    if (/^(157|159|163|176|177|178|179)/.test(national)) return { carrier: 'O2 / Telefónica Germany', lineType: 'MOBILE' };
    if (national.startsWith('800')) return { carrier: 'Germany Toll-Free', lineType: 'TOLL_FREE' };
  }

  // UK (+44)
  if (dialCode === '44') {
    if (national.startsWith('7')) return { carrier: 'UK Mobile Network (EE/O2/Vodafone/Three)', lineType: 'MOBILE' };
    if (/^(800|808)/.test(national)) return { carrier: 'UK Toll-Free', lineType: 'TOLL_FREE' };
    if (national.startsWith('20')) return { carrier: 'BT / Fixed Line', lineType: 'LANDLINE', cityOrRegion: 'London' };
  }

  // US / Canada (+1)
  if (dialCode === '1') {
    const npa = national.slice(0, 3);
    if (/^(800|833|844|855|866|877|888)$/.test(npa)) return { carrier: 'NANP Toll-Free', lineType: 'TOLL_FREE' };
    if (/^(500|521|522|533|544|566|577|588)$/.test(npa)) return { carrier: 'NANP Personal / VoIP', lineType: 'VOIP' };
    return { carrier: 'NANP Carrier (US/CA)', lineType: 'UNKNOWN' };
  }

  // Georgia (+995)
  if (dialCode === '995' && national.startsWith('5')) {
    return { carrier: 'Georgian Mobile (MagtiCom / Silknet / Cellfie)', lineType: 'MOBILE' };
  }

  return { carrier: 'Unknown', lineType: 'UNKNOWN' };
}

export class PhoneIntelProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'phone-intel',
    displayName: 'Phone Number OSINT, Carrier & Messengers',
    description: 'Normalize E.164 format, validate country length, detect mobile carrier/line type/timezone, and generate Telegram/WhatsApp/Viber & dork pivots',
    supports: [EntityKind.PHONE],
    requiresApiKey: false,
    freeTier: 'Built-in telecom NDC/carrier intelligence (no API key)',
    homepage: 'https://www.itu.int/rec/T-REC-E.164',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const raw = ctx.value.trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return {
        data: {
          input: raw,
          valid_e164_length: false,
          note: 'Phone number should contain 7 to 15 digits (ITU E.164)',
        },
      };
    }

    const e164 = `+${digits}`;
    let dialCodeDigits = '';
    let meta: CountryMeta | undefined;
    for (const len of [3, 2, 1]) {
      const pref = digits.slice(0, len);
      if (COUNTRY_CODES[pref]) {
        dialCodeDigits = pref;
        meta = COUNTRY_CODES[pref];
        break;
      }
    }

    const national = dialCodeDigits ? digits.slice(dialCodeDigits.length) : digits;
    const lengthValidForCountry = meta
      ? digits.length >= meta.expectedDigits[0] && digits.length <= meta.expectedDigits[1]
      : true;
    const carrierInfo = dialCodeDigits
      ? detectCarrierAndLineType(dialCodeDigits, national)
      : { carrier: 'Unknown', lineType: 'UNKNOWN' as const };

    // Common search formats for Google / OSINT dorking
    const nationalWithZero = national.startsWith('0') ? national : `0${national}`;
    const dorkQuery = `"${e164}" OR "${digits}" OR "${nationalWithZero}"`;

    const riskSignals: Array<{ type: string; severity: 'INFO' | 'LOW' | 'MEDIUM'; score: number; description: string }> = [
      {
        type: 'phone_intel',
        severity: 'INFO',
        score: 1,
        description: `Normalized ${e164} · ${meta ? `${meta.country} [${meta.iso}]` : 'unknown country'} · ${carrierInfo.carrier} (${carrierInfo.lineType})`,
      },
    ];

    if (carrierInfo.lineType === 'VOIP') {
      riskSignals.push({
        type: 'voip_number',
        severity: 'LOW',
        score: 3,
        description: `Number ${e164} belongs to a VoIP / virtual telecom range (${carrierInfo.carrier})`,
      });
    }
    if (!lengthValidForCountry && meta) {
      riskSignals.push({
        type: 'invalid_national_length',
        severity: 'LOW',
        score: 2,
        description: `Digit count (${digits.length}) does not match expected ${meta.iso} length (${meta.expectedDigits[0]}–${meta.expectedDigits[1]})`,
      });
    }

    const relatedEntities =
      carrierInfo.carrier && carrierInfo.carrier !== 'Unknown' && !carrierInfo.carrier.startsWith('NANP')
        ? [
            {
              kind: EntityKind.COMPANY,
              value: carrierInfo.carrier,
              relation: 'carrier_operator',
              confidence: 0.8,
            },
          ]
        : [];

    return {
      data: {
        input: raw,
        e164,
        national_number: national,
        digits_count: digits.length,
        valid_e164_length: true,
        valid_country_length: lengthValidForCountry,
        dial_code: dialCodeDigits ? `+${dialCodeDigits}` : 'unknown',
        country: meta?.country || 'Unknown',
        iso_code: meta?.iso || 'N/A',
        region: meta?.region || 'Unknown',
        timezone: meta?.timezone || 'Unknown',
        carrier: carrierInfo.carrier,
        line_type: carrierInfo.lineType,
        ...(carrierInfo.cityOrRegion ? { city_or_area: carrierInfo.cityOrRegion } : {}),
        telegram_link: `https://t.me/+${digits}`,
        whatsapp_link: `https://wa.me/${digits}`,
        viber_link: `viber://chat?number=%2B${digits}`,
        google_dork: `https://www.google.com/search?q=${encodeURIComponent(dorkQuery)}`,
        truecaller_lookup: `https://www.truecaller.com/search/${(meta?.iso || 'us').split('/')[0].toLowerCase()}/${national}`,
        note: 'MNP (number portability) can move a mobile number between domestic carriers; verify via live messenger/HLR if attribution is critical.',
      },
      relatedEntities,
      riskSignals,
    };
  }
}
