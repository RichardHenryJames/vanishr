// First-party campaign attribution: the utm_* fields of the link a visit started from.
import type { AnalyticsBatch } from './types';

export type CampaignFields = Pick<AnalyticsBatch, 'utmSource' | 'utmMedium' | 'utmCampaign'>;

/** Reads them from a URL, path or query string. Parsed by hand so it behaves the same in every JavaScript engine. */
export function campaignFields(url: string): CampaignFields {
  const at = url.indexOf('?');
  const query = at < 0 ? '' : url.slice(at + 1).split('#')[0]!;
  const found = new Map<string, string>();
  for (const pair of query.split('&')) {
    const [key = '', value = ''] = pair.split('=');
    try {
      found.set(key, decodeURIComponent(value.replace(/\+/g, ' ')).trim().slice(0, 64));
    } catch {
      // A malformed field is ignored.
    }
  }
  return { utmSource: found.get('utm_source') || null, utmMedium: found.get('utm_medium') || null, utmCampaign: found.get('utm_campaign') || null };
}

export const hasCampaign = (c: CampaignFields): boolean => Boolean(c.utmSource || c.utmMedium || c.utmCampaign);
