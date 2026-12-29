'use client';

import type { UserSummary, VenueGoing, Visibility3 } from '@irl/shared';
import { dark, light } from '@irl/shared/tokens';
import { Bell, Heart, Star } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { EventCard, EventHeroContent, EventHeroMedia } from '@/components/cards/EventCard';
import { GoingPanel, type GoingApi } from '@/components/cards/GoingPanel';
import { withMyEntry } from '@/components/cards/goingLogic';
import { GoingPlanCard, HangoutCard, VenueCard } from '@/components/cards/PlaceCards';
import { CommunityCard, PlanCard, UserRow } from '@/components/cards/SocialCards';
import { AvatarStack } from '@/components/motion/AvatarStack';
import { BurstButton } from '@/components/motion/BurstButton';
import { CountTicker } from '@/components/motion/CountTicker';
import { HeroCarousel } from '@/components/motion/HeroCarousel';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { Rail } from '@/components/motion/Rail';
import { Sheet } from '@/components/motion/Sheet';
import { CrossFade, Skeleton, SkeletonText } from '@/components/motion/Skeleton';
import { LanguageToggle, ThemeToggle } from '@/components/shell/Toggles';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Checkbox, Field, OtpInput, Select, Switch, TextInput } from '@/components/ui/Form';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Segmented, Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { createFixtures, dataImageUrl, VENUE_TYPES } from '@/fixtures';

/** An in-memory stand-in for the going endpoints so the panel is fully interactive without an API. */
function memoryGoing(initial: VenueGoing, me: UserSummary): GoingApi {
  let state = initial;
  return {
    load: async () => state,
    set: async (date, body: { visibility: Visibility3 }) => {
      state = withMyEntry(state, date, { date, window: null, visibility: body.visibility, note: null }, me);
      return state;
    },
    clear: async (date) => {
      state = withMyEntry(state, date, null, me);
      return state;
    },
  };
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} className="flex flex-col gap-4">
      <h2 id={`${id}-t`} className="border-b border-line pb-2 text-section">
        {title}
      </h2>
      {children}
    </section>
  );
}

const TYPE_SCALE = ['text-display', 'text-headline', 'text-section', 'text-event-title', 'text-subsection', 'text-body', 'text-secondary', 'text-meta', 'text-caption'];

/** Developer gallery of every building block, fed by `src/fixtures`. English only: it is never shown to users. */
export function DesignGallery({ now }: { now: string }) {
  const fx = useMemo(() => createFixtures({ imageUrl: dataImageUrl, now: new Date(now) }), [now]);
  const [going] = useState(() => memoryGoing(fx.goingFor(fx.venues.cubbon.id), fx.users.me));
  const [initialGoing] = useState(() => fx.goingFor(fx.venues.cubbon.id));
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [segment, setSegment] = useState<'a' | 'b' | 'c'>('a');
  const [tab, setTab] = useState<'one' | 'two'>('one');
  const [chips, setChips] = useState<string[]>(['Live music']);
  const [checked, setChecked] = useState(true);
  const [switched, setSwitched] = useState(true);
  const [otp, setOtp] = useState('12');
  const [liked, setLiked] = useState(false);
  const [starred, setStarred] = useState(true);
  const [count, setCount] = useState(41);
  const [ready, setReady] = useState(false);

  const published = fx.events.filter((e) => e.status === 'published');
  const people = [fx.users.aanya, fx.users.rohan, fx.users.priya, fx.users.kabir, fx.users.zoya];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-headline">Design gallery</h1>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      <Block id="hero" title="Hero carousel">
        <HeroCarousel
          items={published.slice(0, 4)}
          label="Featured"
          getKey={(e) => e.id}
          renderMedia={(e, i) => <EventHeroMedia event={e} priority={i === 0} />}
          renderContent={(e) => <EventHeroContent event={e} />}
        />
      </Block>

      <Block id="rails" title="Rails and cards">
        <SectionHeader title="Editorial event cards" subtitle="Scroll-snap rail with a peeking next card" seeAllHref="/explore" seeAllLabel="See all" />
        <Rail label="Editorial event cards" itemClassName="w-[78%] max-w-[320px] sm:w-[300px]">
          {published.slice(0, 6).map((e) => (
            <EventCard key={e.id} event={e} />
          ))}
        </Rail>
        <SectionHeader title="Hangouts" />
        <Rail label="Hangouts" itemClassName="w-[72%] max-w-[300px] sm:w-[280px]">
          {fx.hangouts.slice(0, 6).map((h) => (
            <HangoutCard key={h.id} hangout={h} />
          ))}
        </Rail>
        <SectionHeader title="Venues, plans out, communities, plans" />
        <Rail label="Mixed cards" itemClassName="w-[72%] max-w-[300px] sm:w-[280px]">
          <VenueCard venue={fx.venues.banyan} />
          <GoingPlanCard plan={{ venue: fx.venues.cubbon, entry: { date: now.slice(0, 10), window: 'evening', visibility: 'followers', note: null }, overlap: { count: 2, sample: [fx.users.aanya, fx.users.rohan] } }} />
          {fx.communities.slice(0, 2).map((c) => (
            <CommunityCard key={c.id} community={c} />
          ))}
          {fx.plans.map((p) => (
            <PlanCard key={p.id} plan={p} />
          ))}
        </Rail>
        <div className="grid gap-3 md:grid-cols-2">
          <EventCard event={published[0]!} variant="compact" />
          <EventCard event={fx.events.find((e) => e.status === 'cancelled')!} variant="map" />
        </div>
      </Block>

      <Block id="going" title="Going panel">
        <GoingPanel venueId={fx.venues.cubbon.id} timezone="Asia/Kolkata" initial={initialGoing} client={going} viewer={fx.users.me} />
      </Block>

      <Block id="motion" title="Motion kit">
        <div className="flex flex-wrap items-center gap-4">
          <BurstButton pressed={liked} onPressedChange={setLiked} label="Save" icon={Heart} />
          <BurstButton pressed={starred} onPressedChange={setStarred} label="Interested" icon={Star} showLabel />
          <span className="flex items-center gap-2 text-headline">
            <CountTicker value={count} />
          </span>
          <Button variant="secondary" size="sm" onClick={() => setCount((c) => c + 1)}>
            Add one
          </Button>
          <AvatarStack users={people} total={23} max={4} size={32} />
          <AvatarStack users={people.slice(0, 2)} ring="friend" size={40} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setSheet(true)}>
            Open sheet
          </Button>
          <Button variant="secondary" onClick={() => setDialog(true)}>
            Open dialog
          </Button>
          <Button variant="secondary" leading={<Bell size={18} aria-hidden="true" />} onClick={() => toast({ tone: 'success', title: 'Saved to your list' })}>
            Success toast
          </Button>
          <Button variant="secondary" onClick={() => toast({ tone: 'error', title: 'That did not go through', action: { label: 'Retry', onClick: () => undefined } })}>
            Error toast
          </Button>
          <Button variant="ghost" onClick={() => setReady((r) => !r)}>
            Toggle skeleton
          </Button>
        </div>
        <CrossFade
          ready={ready}
          label="Loading"
          className="max-w-xs"
          skeleton={
            <div className="flex flex-col gap-3">
              <Skeleton ratio={4 / 3} className="rounded-card" />
              <SkeletonText lines={3} />
            </div>
          }
        >
          <EventCard event={published[1]!} />
        </CrossFade>
      </Block>

      <Block id="controls" title="Buttons, chips, badges">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="inverse">Inverse</Button>
          <Button variant="danger">Danger</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Button loading loadingLabel="Saving">
            Saving
          </Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {['Live music', 'Specialty coffee', 'Trekking', 'Stand-up'].map((name) => (
            <Chip key={name} selected={chips.includes(name)} onSelectedChange={(on) => setChips((list) => (on ? [...list, name] : list.filter((c) => c !== name)))}>
              {name}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge kind="sample" />
          <StatusBadge kind="suggestion" />
          <StatusBadge kind="verified" />
          <StatusBadge kind="free" />
          <StatusBadge kind="cancelled" />
          <StatusBadge kind="soon" />
          <Badge tone="violet">Violet</Badge>
        </div>
        <Segmented
          label="Segmented"
          value={segment}
          onChange={setSegment}
          items={[
            { id: 'a', label: 'Today' },
            { id: 'b', label: 'Weekend' },
            { id: 'c', label: 'This week' },
          ]}
        />
        <Tabs
          label="Tabs"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'one', label: 'Going', panel: <UserRow user={fx.users.aanya} ring="friend" /> },
            { id: 'two', label: 'Interested', panel: <UserRow user={fx.users.priya} /> },
          ]}
        />
      </Block>

      <Block id="forms" title="Form controls">
        <div className="grid max-w-md gap-4">
          <Field label="Email" hint="We send a one-time code." required>
            <TextInput type="email" placeholder="you@example.com" />
          </Field>
          <Field label="Name" error="Enter at least 2 characters.">
            <TextInput defaultValue="A" />
          </Field>
          <Field label="City">
            <Select defaultValue="blr">
              <option value="blr">Bengaluru</option>
              <option value="bom">Mumbai</option>
            </Select>
          </Field>
          <OtpInput value={otp} onChange={setOtp} label="Code" />
          <Checkbox checked={checked} onCheckedChange={setChecked}>
            I am 18 or older
          </Checkbox>
          <Switch checked={switched} onCheckedChange={setSwitched} label="Going updates" hint="When people you follow are going out." />
        </div>
      </Block>

      <Block id="art" title="Place art">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          {VENUE_TYPES.map((type) => (
            <li key={type.id}>
              <PlaceArt seed={type.id} icon={type.icon} venueType={type.id} ratio={4 / 3} className="rounded-card" />
              <p className="mt-1 text-caption font-bold text-fg-2">{type.names.en}</p>
            </li>
          ))}
          <li>
            <PlaceArt seed="community" icon="music" color="#8D75FF" ratio={4 / 3} className="rounded-card" />
            <p className="mt-1 text-caption font-bold text-fg-2">Generated (no venue type)</p>
          </li>
        </ul>
      </Block>

      <Block id="states" title="Empty and error states">
        <div className="grid gap-3 md:grid-cols-3">
          <EmptyState compact art="nobody-going" title="Nobody yet" body="Be the first to say you are going." action={<Button size="sm">I&apos;m going</Button>} />
          <ErrorState compact onRetry={() => undefined} />
          <ErrorState compact offline onRetry={() => undefined} />
        </div>
      </Block>

      <Block id="type" title="Type scale and colour">
        <div className="flex flex-col gap-1">
          {TYPE_SCALE.map((name) => (
            <p key={name} className={name}>
              {name.replace('text-', '')}: Make real plans. असली प्लान बनाइए।
            </p>
          ))}
        </div>
        {(
          [
            ['Light', light],
            ['Dark', dark],
          ] as const
        ).map(([name, theme]) => (
          <div key={name}>
            <h3 className="mb-2 text-subsection">{name}</h3>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {Object.entries(theme).map(([token, value]) => (
                <li key={token} className="overflow-hidden rounded-control bg-raised text-caption shadow-card">
                  <span className="block h-10 w-full" style={{ background: value }} />
                  <span className="block truncate px-2 py-1 font-bold">{token}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Block>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="Bottom sheet" description="Drag the handle between the stops, or swipe down to close." snapPoints={[0.4, 0.85]} initialSnap={0}>
        <ul className="divide-y divide-line">
          {people.concat(people).map((u, i) => (
            <li key={i}>
              <UserRow user={u} />
            </li>
          ))}
        </ul>
      </Sheet>
      <Dialog
        open={dialog}
        onClose={() => setDialog(false)}
        title="Leave this plan?"
        description="You can join again from the invite link."
        actions={
          <>
            <Button variant="ghost" onClick={() => setDialog(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => setDialog(false)}>
              Leave
            </Button>
          </>
        }
      />
    </div>
  );
}
