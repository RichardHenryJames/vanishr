/**
 * Local sample data for mock mode (EXPO_PUBLIC_API_URL=mock, non-production only), the /_design screen and tests.
 * Everything is labelled as sample data (confidence "demo"). Never shipped in a production build.
 */
import type {
  CategoryChip,
  City,
  CommunitySummary,
  EventCard,
  GoingDay,
  HangoutCard,
  HomeFeed,
  Me,
  MetaResponse,
  PlanSummary,
  UserSummary,
  VenueSummary,
  AppNotification,
} from '@irl/shared';

export const FIXTURE_MARKER = 'irl-fixture';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function inHours(hours: number, minutes = 0): string {
  const at = new Date();
  at.setHours(at.getHours() + hours, minutes, 0, 0);
  return at.toISOString();
}

const city = (n: number, slug: string, name: string, lat: number, lng: number, status: City['status'] = 'live'): City => ({
  id: id(100 + n), slug, name, nameLocal: null, countryCode: 'IN', timezone: 'Asia/Kolkata', currency: 'INR', locale: 'en-IN',
  center: { lat, lng }, radiusKm: 40, status,
});

export const cities: City[] = [
  city(1, 'bengaluru', 'Bengaluru', 12.9716, 77.5946),
  city(2, 'mumbai', 'Mumbai', 19.076, 72.8777),
  city(3, 'delhi-ncr', 'Delhi NCR', 28.6139, 77.209),
  city(4, 'hyderabad', 'Hyderabad', 17.385, 78.4867),
  city(5, 'pune', 'Pune', 18.5204, 73.8567),
  city(6, 'chennai', 'Chennai', 13.0827, 80.2707),
  city(7, 'kolkata', 'Kolkata', 22.5726, 88.3639),
  city(8, 'ahmedabad', 'Ahmedabad', 23.0225, 72.5714),
  city(9, 'jaipur', 'Jaipur', 26.9124, 75.7873, 'coming_soon'),
  city(10, 'goa', 'Goa', 15.2993, 74.124, 'coming_soon'),
];

export const categories: CategoryChip[] = [
  { id: 'music', name: 'Music', color: '#8D75FF', icon: 'musical-notes' },
  { id: 'comedy', name: 'Comedy', color: '#E0705A', icon: 'happy' },
  { id: 'food', name: 'Food & drink', color: '#D6893A', icon: 'restaurant' },
  { id: 'outdoors', name: 'Outdoors', color: '#2F9E8F', icon: 'leaf' },
  { id: 'tech', name: 'Tech', color: '#4C6EF5', icon: 'laptop' },
  { id: 'arts', name: 'Arts', color: '#B04A8B', icon: 'color-palette' },
];

const interestNames: [string, string, string | null][] = [
  ['live-music', 'Live music', 'music'], ['standup', 'Stand-up', 'comedy'], ['cafes', 'Cafés', 'food'], ['street-food', 'Street food', 'food'],
  ['trekking', 'Trekking', 'outdoors'], ['running', 'Running', 'outdoors'], ['startups', 'Startups', 'tech'], ['theatre', 'Theatre', 'arts'],
  ['photography', 'Photography', 'arts'], ['board-games', 'Board games', null], ['books', 'Books', null], ['dance', 'Dance', 'music'],
];
const hindiInterests = ['लाइव म्यूज़िक', 'स्टैंड-अप', 'कैफ़े', 'स्ट्रीट फ़ूड', 'ट्रेकिंग', 'दौड़', 'स्टार्टअप', 'थिएटर', 'फ़ोटोग्राफ़ी', 'बोर्ड गेम', 'किताबें', 'डांस'];

export const meta: MetaResponse = {
  cities,
  categories: categories.map((c) => ({ id: c.id, names: { en: c.name, hi: c.name }, icon: c.icon, color: c.color })),
  interests: interestNames.map(([slug, name, categoryId], i) => ({ id: slug, categoryId, names: { en: name, hi: hindiInterests[i]! } })),
  venueTypes: [
    { id: 'cafe', categoryId: 'food', names: { en: 'Café', hi: 'कैफ़े' }, icon: 'cafe' },
    { id: 'restaurant', categoryId: 'food', names: { en: 'Restaurant', hi: 'रेस्तराँ' }, icon: 'restaurant' },
    { id: 'park', categoryId: 'outdoors', names: { en: 'Park', hi: 'पार्क' }, icon: 'leaf' },
    { id: 'bar', categoryId: 'food', names: { en: 'Bar', hi: 'बार' }, icon: 'beer' },
    { id: 'theatre', categoryId: 'arts', names: { en: 'Theatre', hi: 'थिएटर' }, icon: 'film' },
    { id: 'bookstore', categoryId: null, names: { en: 'Bookstore', hi: 'किताबों की दुकान' }, icon: 'book' },
  ],
  minAppVersion: { android: '1.0.0', ios: '1.0.0', web: '1.0.0' },
  features: { ads: true },
  webBaseUrl: 'https://irl-web.example.test',
};

const person = (n: number, username: string, displayName: string): UserSummary => ({ id: id(200 + n), username, displayName, avatar: null });
export const people: UserSummary[] = [
  person(1, 'aanya', 'Aanya Rao'), person(2, 'kabir', 'Kabir Mehta'), person(3, 'meera', 'Meera Iyer'), person(4, 'rohan', 'Rohan Das'),
  person(5, 'isha', 'Isha Kapoor'), person(6, 'dev', 'Dev Nair'),
];

function venue(n: number, name: string, venueType: string, locality: string, going: number, citySlug = 'bengaluru'): VenueSummary {
  return {
    id: id(300 + n), slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), citySlug, name, locality, address: `${locality}, Bengaluru`,
    location: { lat: 12.97 + n / 500, lng: 77.59 + n / 500 }, cover: null, categoryIds: [], kind: venueType === 'park' ? 'outdoor' : 'venue',
    distanceKm: null, confidence: 'demo', upcomingCount: n % 3, venueType, attribution: '© OpenStreetMap contributors', goingThisWeek: going,
  };
}

export const venues: VenueSummary[] = [
  venue(1, 'Third Wave Roasters', 'cafe', 'Indiranagar', 14),
  venue(2, 'Cubbon Park', 'park', 'MG Road', 31),
  venue(3, 'Toit Brewpub', 'bar', 'Indiranagar', 22),
  venue(4, 'Ranga Shankara', 'theatre', 'JP Nagar', 9),
  venue(5, 'Blossom Book House', 'bookstore', 'Church Street', 0),
  venue(6, 'Vidyarthi Bhavan', 'restaurant', 'Basavanagudi', 17),
];

function event(n: number, title: string, category: number, hoursAhead: number, v: number, free: boolean, friends = 0): EventCard {
  const at = venues[v]!;
  return {
    id: id(400 + n), slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), citySlug: 'bengaluru', title, category: categories[category]!,
    startsAt: inHours(hoursAhead, 30), endsAt: inHours(hoursAhead + 2), timezone: 'Asia/Kolkata',
    venue: { id: at.id, slug: at.slug, name: at.name }, locationName: null, location: at.location, distanceKm: null,
    price: { isFree: free, min: free ? null : 299, max: null, currency: 'INR', label: free ? 'Free' : '₹299' },
    cover: null, organizer: null, interestedCount: 12 + n * 3, goingCount: 5 + n * 2, saveCount: n,
    friendsGoing: { count: friends, sample: people.slice(0, friends) }, confidence: 'demo', status: 'published', reasons: [],
    me: { saved: false, attendance: null },
  };
}

export const events: EventCard[] = [
  event(1, 'Sunset Indie Sessions', 0, 5, 2, false, 3),
  event(2, 'Open Mic Comedy Night', 1, 27, 3, false, 1),
  event(3, 'Sunday Cubbon Cleanup Walk', 3, 50, 1, true, 2),
  event(4, 'Filter Coffee Crawl', 2, 74, 0, false),
  event(5, 'Founders Breakfast Meetup', 4, 30, 5, true, 1),
  event(6, 'Watercolour in the Park', 5, 100, 1, true),
  event(7, 'Vinyl Listening Room', 0, 122, 4, false),
  event(8, 'Late Night Improv Jam', 1, 7, 3, false),
];

export const hangouts: HangoutCard[] = venues.map((v, i) => ({
  ...v,
  going: { date: null, count: v.goingThisWeek, friends: { count: i < 3 ? 3 - i : 0, sample: people.slice(i, i + (i < 3 ? 3 - i : 0)) } },
}));

export const communities: CommunitySummary[] = ['Indiranagar Runners', 'Bangalore Book Club', 'Weekend Trekkers', 'Film Photography Walks'].map((name, i) => ({
  id: id(500 + i), slug: name.toLowerCase().replace(/ /g, '-'), citySlug: 'bengaluru', name, description: null, cover: null,
  category: categories[[3, 5, 3, 5][i]!]!, memberCount: 40 + i * 37, visibility: 'public', joinPolicy: 'open', confidence: 'demo', me: null,
  memberSample: people.slice(i, i + 3),
}));

export const plans: PlanSummary[] = [
  { id: id(601), title: 'Saturday dinner, somewhere new', timeLabel: 'This Saturday', startsAt: null, status: 'voting', memberCount: 4, optionCount: 3, host: people[1]!, cover: null, me: { role: 'member', status: 'joined' } },
  { id: id(602), title: 'Nandi Hills sunrise ride', timeLabel: null, startsAt: inHours(60), status: 'finalized', memberCount: 6, optionCount: 2, host: people[0]!, cover: null, me: { role: 'member', status: 'joined' } },
];

export function goingDays(count = 14): GoingDay[] {
  const out: GoingDay[] = [];
  const base = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(base.getTime() + i * 86_400_000);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const busy = [6, 2, 0, 4, 9, 14, 11, 0, 1, 3, 0, 5, 8, 2][i % 14]!;
    out.push({ date, count: busy, friends: busy > 3 ? people.slice(0, 2) : busy > 1 ? people.slice(2, 3) : [], people: busy > 2 ? people.slice(3, 6) : [], mine: null });
  }
  return out;
}

const section = { subtitle: null, seeAll: null };

export function homeFeed(citySlug: string): HomeFeed {
  const cityRow = cities.find((c) => c.slug === citySlug) ?? cities[0]!;
  return {
    city: cityRow,
    generatedAt: new Date().toISOString(),
    curatedOnly: true,
    sections: [
      { ...section, id: 'hero', kind: 'events', layout: 'hero', title: 'Tonight and soon', items: [events[0]!, events[7]!, events[1]!, events[4]!] },
      { ...section, id: 'categories', kind: 'categories', layout: 'chips', title: 'Browse by mood', items: categories },
      { ...section, id: 'weekend', kind: 'events', layout: 'carousel', title: 'This weekend', items: events.slice(2, 8) },
      { ...section, id: 'hangouts', kind: 'hangouts', layout: 'carousel', title: 'Where people are heading', subtitle: 'Places with plans this week', items: hangouts },
      { ...section, id: 'communities', kind: 'communities', layout: 'carousel', title: 'Find your people', items: communities },
      { ...section, id: 'plans', kind: 'plans', layout: 'carousel', title: 'Your Squad Plans', items: plans },
      { ...section, id: 'popular', kind: 'events', layout: 'list', title: 'Popular in your city', items: events.slice(0, 4) },
    ],
  };
}

export function me(overrides: Partial<Me> = {}): Me {
  return {
    id: id(1), username: 'you', displayName: 'Sample Person', avatar: null, email: 'sample@example.com', emailVerified: true, role: 'user',
    locale: 'en', cityId: cities[0]!.id, citySlug: 'bengaluru', referralCode: 'SAMPLE1', interestIds: ['live-music', 'cafes', 'trekking'],
    profile: { bio: null, website: null, instagramHandle: null, visibility: 'public', activityVisibility: 'followers', goingVisibility: 'followers', showAttended: true },
    onboardingDone: false, adultConfirmed: true, counts: { followers: 12, following: 18 }, organizerIds: [],
    ...overrides,
  };
}

export const notifications: AppNotification[] = [
  { id: id(701), type: 'invitation', title: 'Kabir invited you to a plan', body: 'Saturday dinner, somewhere new', actor: people[1]!, target: { kind: 'plan', id: id(601), citySlug: null, slug: null, username: null }, readAt: null, createdAt: inHours(-2) },
  { id: id(702), type: 'going_friend', title: 'Aanya is heading to Cubbon Park', body: 'Sunday morning', actor: people[0]!, target: { kind: 'venue', id: venues[1]!.id, citySlug: 'bengaluru', slug: venues[1]!.slug, username: null }, readAt: null, createdAt: inHours(-20) },
  { id: id(703), type: 'event_reminder', title: 'Sunset Indie Sessions is tonight', body: null, actor: null, target: { kind: 'event', id: events[0]!.id, citySlug: 'bengaluru', slug: events[0]!.slug, username: null }, readAt: inHours(-1), createdAt: inHours(-30) },
];
