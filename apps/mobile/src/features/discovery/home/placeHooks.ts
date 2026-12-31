import type { PlaceItem } from '@irl/shared';
import { useCity, useMeta, venueTypeName } from '@/api/meta';
import { useQuickGoing } from '@/going/useQuickGoing';
import { useLang } from '@/state/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { deviceTimeZone } from '@/util/dates';
import { apiIcon } from '../icons';
import { todayKey } from '../time';

/** Name, icon and colour of a kind of place, from /v1/meta. */
export function useVenueTypeInfo(venueType: string) {
  const meta = useMeta();
  const lang = useLang();
  const { colors } = useTheme();
  const type = meta.data?.venueTypes.find((v) => v.id === venueType);
  return {
    name: venueTypeName(meta.data, venueType, lang),
    icon: apiIcon(type?.icon),
    color: meta.data?.categories.find((c) => c.id === type?.categoryId)?.color ?? colors.violet,
  };
}

/** A place card's "I'm going": the day it is about, the person's answer and the count including it. */
export function usePlaceGoing(place: PlaceItem) {
  const timezone = useCity(place.citySlug)?.timezone ?? deviceTimeZone();
  const hangout = 'going' in place ? place : null;
  const date = hangout?.viewerDate ?? hangout?.going.date ?? todayKey(timezone);
  const quick = useQuickGoing(place.id, date, hangout?.viewerGoing === true);
  // A plain place (no viewer answer) may already include the person in its count after a reload, so only hangouts adjust it.
  const count = Math.max(0, hangout ? hangout.going.count + quick.delta : place.goingThisWeek);
  return { date, count, going: quick.going, toggle: quick.toggle };
}
