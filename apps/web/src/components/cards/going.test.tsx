import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoingPanel, type GoingApi } from '@/components/cards/GoingPanel';
import { createFixtures, dataImageUrl } from '@/fixtures';
import { buildDays } from '@/lib/dates';
import { mockMotionPreference, renderApp } from '@/test-utils';
import { dayOf, peopleFor, withMyEntry } from './goingLogic';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }), usePathname: () => '/' }));

const fx = createFixtures({ imageUrl: dataImageUrl });
const me = fx.users.me;
const venueId = fx.venues.cubbon.id;
const today = buildDays('Asia/Kolkata', 1)[0]!;
const entry = { date: today, window: null, visibility: 'followers' as const, note: null };

describe('going logic', () => {
  const data = { venueId, timezone: 'Asia/Kolkata', days: [{ date: today, count: 5, friends: [fx.users.aanya], people: [fx.users.aanya, fx.users.dev], mine: null }] };

  it('lists friends first, never twice, and counts the hidden rest', () => {
    const list = peopleFor(dayOf(data, today), me);
    expect(list.friends.map((u) => u.username)).toEqual(['aanya']);
    expect(list.others.map((u) => u.username)).toEqual(['devp']);
    expect(list.hidden).toBe(3);
  });

  it('counts the viewer once and lists them only when public', () => {
    const mine = withMyEntry(data, today, entry, me);
    expect(dayOf(mine, today).count).toBe(6);
    expect(dayOf(mine, today).people).not.toContainEqual(me);
    const shown = withMyEntry(mine, today, { ...entry, visibility: 'public' }, me);
    expect(dayOf(shown, today).count).toBe(6);
    expect(dayOf(shown, today).people[0]).toEqual(me);
    expect(dayOf(withMyEntry(shown, today, null, me), today).count).toBe(5);
  });
});

describe('GoingPanel', () => {
  beforeEach(() => mockMotionPreference(true));
  const initial = fx.goingFor(venueId);
  const panel = (client: GoingApi) => <GoingPanel venueId={venueId} timezone="Asia/Kolkata" initial={initial} client={client} viewer={me} />;
  const client = (set: GoingApi['set']): GoingApi => ({ load: async () => initial, set, clear: async () => initial });

  it('shares with followers by default, says so, and confirms optimistically', async () => {
    const set = vi.fn<GoingApi['set']>(() => new Promise(() => undefined));
    renderApp(panel(client(set)));
    expect(screen.getByText(/visible to: followers/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^i'm going$/i }));
    expect(await screen.findByRole('button', { name: /not going anymore/i })).toBeInTheDocument();
    await waitFor(() => expect(set).toHaveBeenCalledWith(today, { visibility: 'followers', window: null }));
  });

  it('rolls back and offers Retry when the API refuses', async () => {
    renderApp(panel(client(vi.fn(async () => Promise.reject(new Error('nope'))))));
    fireEvent.click(screen.getByRole('button', { name: /^i'm going$/i }));
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^i'm going$/i })).toBeInTheDocument();
  });
});
