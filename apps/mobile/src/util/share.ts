import { Linking, Share } from 'react-native';
import { formatEventWhen, type EventCard, type Lang, type PlanDetail } from '@irl/shared';
import { webBase } from '@/linking/webBase';
import { deviceTimeZone, isIdea } from '@/util/dates';

/** The live web app, for a build that knows no web address: shared links must open for people without the app. */
const LIVE_WEB = 'https://irl-web.salmonmoss-bbde18e4.centralindia.azurecontainerapps.io';

export function publicUrl(path: string): string {
  return `${webBase() || LIVE_WEB}${path}`;
}

export interface ShareFacts {
  when?: string | null;
  place?: string | null;
}

/** Chat-friendly: what, when, where, then the link alone on the last line so WhatsApp can preview it. */
export function shareMessage(lead: string, url: string, { when, place }: ShareFacts = {}): string {
  return [lead, when ? `🗓️ ${when}` : '', place ? `📍 ${place}` : '', url].filter(Boolean).join('\n');
}

/** Time in the event city's zone. An undated idea names none, as on cards. */
export function eventShareFacts(event: Pick<EventCard, 'startsAt' | 'timezone' | 'confidence' | 'venue' | 'locationName'>, lang: Lang, city?: string): ShareFacts {
  return {
    when: isIdea(event) ? null : formatEventWhen(event.startsAt, event.timezone, lang),
    place: [event.venue?.name ?? event.locationName, city].filter(Boolean).join(', '),
  };
}

/** The decided (or only) option gives the venue; time is in the plan city's zone. */
export function planShareFacts(plan: Pick<PlanDetail, 'startsAt' | 'timeZone' | 'timeLabel' | 'options' | 'chosenOptionId'>, lang: Lang, city?: string): ShareFacts {
  const option = plan.options.find((o) => o.id === plan.chosenOptionId) ?? (plan.options.length === 1 ? plan.options[0] : undefined);
  const venue = option?.venue?.name ?? option?.event?.venue?.name ?? option?.event?.locationName;
  return {
    when: plan.startsAt ? formatEventWhen(plan.startsAt, plan.timeZone ?? deviceTimeZone(), lang) : plan.timeLabel,
    place: [venue, city].filter(Boolean).join(', '),
  };
}

/** System share sheet. The URL is in the message (Android ignores `url`) and in `url` for iOS. */
export async function shareUrl(title: string, url: string, facts?: ShareFacts) {
  try {
    await Share.share({ message: shareMessage(title, url, facts), url, title });
  } catch {
    // The person closed the sheet or no app can receive it.
  }
}

export function shareLink(title: string, path: string, facts?: ShareFacts) {
  return shareUrl(title, publicUrl(path), facts);
}

export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
