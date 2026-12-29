import { formatEventWhen, type City, type Lang, type PlanDetail, type PlanSummary } from '@irl/shared';

/** The plan's own words when given ("Saturday evening"), otherwise its start in the plan city's time zone. */
export function planWhen(plan: Pick<PlanSummary, 'timeLabel' | 'startsAt'>, timezone: string, locale: Lang): string | null {
  if (plan.startsAt) {
    const exact = formatEventWhen(plan.startsAt, timezone, locale);
    return plan.timeLabel ? `${plan.timeLabel} · ${exact}` : exact;
  }
  return plan.timeLabel;
}

export function planTimezone(plan: { city?: PlanDetail['city']; timeZone?: string | null }, cities: City[], fallback: string): string {
  return plan.timeZone ?? cities.find((c) => c.slug === plan.city?.slug)?.timezone ?? fallback;
}

/** The option(s) with the most votes, when anyone has voted. */
export function leaders(options: { id: string; votes: number }[]): string[] {
  const top = Math.max(0, ...options.map((o) => o.votes));
  return top === 0 ? [] : options.filter((o) => o.votes === top).map((o) => o.id);
}

/** The optimistic picture of replacing my votes with `optionIds`. */
export function withVotes(plan: PlanDetail, optionIds: string[], me: { id: string; username: string; displayName: string; avatar: PlanDetail['host']['avatar'] }): PlanDetail {
  return {
    ...plan,
    options: plan.options.map((option) => {
      const picked = optionIds.includes(option.id);
      if (picked === option.votedByMe) return option;
      return {
        ...option,
        votedByMe: picked,
        votes: Math.max(0, option.votes + (picked ? 1 : -1)),
        voters: picked ? [...option.voters, { id: me.id, username: me.username, displayName: me.displayName, avatar: me.avatar }] : option.voters.filter((v) => v.id !== me.id),
      };
    }),
  };
}

const icsEscape = (text: string) => text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** A calendar file for a decided plan (no calendar service involved). */
export function planIcs(plan: { id: string; title: string; startsAt: string; endsAt: string | null }, where: string, url: string): string {
  const end = plan.endsAt ?? new Date(Date.parse(plan.startsAt) + 2 * 3_600_000).toISOString();
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//IRL Around//Plans//EN',
    'BEGIN:VEVENT',
    `UID:${plan.id}@irlaround`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(plan.startsAt)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(plan.title)}`,
    where ? `LOCATION:${icsEscape(where)}` : '',
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .filter((line, i, all) => line !== '' || i === all.length - 1)
    .join('\r\n');
}
