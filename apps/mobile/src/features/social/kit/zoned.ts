/** Wall clock time of a city <-> UTC instants, without a date library. */
export interface Wall {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
}

function partsIn(at: number, timeZone: string): Wall {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(at));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour') % 24, min: get('minute') };
}

const asUtc = (w: Wall) => Date.UTC(w.y, w.m - 1, w.d, w.h, w.min);

export function toWall(iso: string, timeZone: string): Wall {
  return partsIn(new Date(iso).getTime(), timeZone);
}

export function fromWall(wall: Wall, timeZone: string): string {
  const guess = asUtc(wall);
  const offset = (at: number) => asUtc(partsIn(at, timeZone)) - at;
  const first = guess - offset(guess);
  return new Date(guess - offset(first)).toISOString();
}

export function addDays(wall: Wall, days: number): Wall {
  const at = new Date(Date.UTC(wall.y, wall.m - 1, wall.d + days, 12));
  return { ...wall, y: at.getUTCFullYear(), m: at.getUTCMonth() + 1, d: at.getUTCDate() };
}

export const dayNumber = (w: Pick<Wall, 'y' | 'm' | 'd'>) => Math.floor(Date.UTC(w.y, w.m - 1, w.d) / 86_400_000);
