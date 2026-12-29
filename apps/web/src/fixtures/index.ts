/**
 * Sample data in the shapes of `@irl/shared`, used by the `/_design` gallery, unit tests and the local mock API
 * (`e2e/mock-api/server.mjs` imports this file through Node's type stripping, so it must only use `import type`).
 * Nothing here is shown to real users: the gallery is off in production and the mock API is a development tool.
 */
import type {
  AppNotification, Category, City, CommunitySummary, EventCard, EventDetail, HangoutCard, HomeFeed, HomeSection, ImageRef, Interest,
  Me, MetaResponse, PlanSummary, Preferences, UserSummary, VenueDetail, VenueGoing, VenueSummary, VenueType,
} from '@irl/shared';

export type ArtStyle = 'stage' | 'dusk' | 'hills' | 'bokeh' | 'water' | 'portrait';

export interface FixtureOptions {
  /** Turns an art style and seed into an image URL (a data URI in the gallery, `/img/...` on the mock API). */
  imageUrl: (style: ArtStyle, seed: string) => string;
  now?: Date;
}

// ------------------------------------------------------------------ generated art (no third-party photos)

const PALETTES: Record<ArtStyle, [string, string, string, string]> = {
  stage: ['#1b1240', '#5a2a8c', '#ff5fa2', '#8d75ff'],
  dusk: ['#1f2350', '#c2577a', '#ffb561', '#ffd9a0'],
  hills: ['#bfe3d0', '#4f9d7a', '#1f5f4d', '#f6e7b4'],
  bokeh: ['#2a160f', '#7a3d22', '#f2a14f', '#ffd58a'],
  water: ['#cfe8ef', '#5fa9c4', '#1d5c7d', '#e9f6c8'],
  portrait: ['#8d75ff', '#f29e7a', '#2b2f55', '#f4e3cf'],
};

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A soft, photo-like scene drawn in SVG: stage lights, a dusk skyline, hills, cafe bokeh, a lake, or a portrait tile. */
export function artSvg(style: ArtStyle, seed: string): string {
  const r = random(hash(`${style}:${seed}`));
  const [a, b, c, d] = PALETTES[style];
  const W = 1200;
  const H = 900;
  const n = (v: number) => Math.round(v);
  const lights = (count: number, color: string, min: number, max: number, yMax: number) =>
    Array.from({ length: count }, () => `<circle cx="${n(r() * W)}" cy="${n(r() * yMax)}" r="${n(min + r() * (max - min))}" fill="${color}" opacity="${(0.15 + r() * 0.45).toFixed(2)}"/>`).join('');
  let scene = '';
  if (style === 'stage') {
    const beams = Array.from({ length: 5 }, (_, i) => {
      const x = 120 + i * 240 + r() * 80;
      return `<path d="M${n(x)} -40 L${n(x - 220 + r() * 100)} ${H} L${n(x + 120 + r() * 100)} ${H} Z" fill="${i % 2 ? c : d}" opacity="0.22"/>`;
    }).join('');
    const crowd = Array.from({ length: 38 }, (_, i) => {
      const x = i * 33 + r() * 20;
      const y = 800 + r() * 60;
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(26 + r() * 12)}" fill="#0d0a22"/><rect x="${n(x - 36)}" y="${n(y + 18)}" width="72" height="140" rx="30" fill="#0d0a22"/>`;
    }).join('');
    scene = `${beams}<g filter="url(#blur)">${lights(26, d, 14, 44, 520)}</g>${crowd}`;
  } else if (style === 'dusk') {
    const towers = Array.from({ length: 22 }, (_, i) => {
      const h = 120 + r() * 260;
      const x = i * 58 - 20;
      const windows = Array.from({ length: 9 }, () => `<rect x="${n(x + 8 + r() * 34)}" y="${n(H - h + 14 + r() * (h - 40))}" width="7" height="10" fill="${d}" opacity="${(r() * 0.9).toFixed(2)}"/>`).join('');
      return `<rect x="${x}" y="${n(H - h)}" width="${n(46 + r() * 22)}" height="${n(h)}" fill="#161533"/>${windows}`;
    }).join('');
    scene = `<circle cx="${n(700 + r() * 200)}" cy="470" r="120" fill="${d}" filter="url(#blur)"/>${towers}`;
  } else if (style === 'hills') {
    const layer = (y: number, color: string, o: number) => `<path d="M0 ${y} C ${n(200 + r() * 100)} ${n(y - 160 - r() * 80)} ${n(420 + r() * 100)} ${n(y + 60)} ${n(650 + r() * 80)} ${n(y - 90)} S ${n(1050 + r() * 80)} ${n(y - 40 - r() * 120)} ${W} ${n(y - 30)} L ${W} ${H} L 0 ${H} Z" fill="${color}" opacity="${o}"/>`;
    scene = `<circle cx="${n(260 + r() * 600)}" cy="230" r="90" fill="${d}"/>${layer(560, b, 0.75)}${layer(690, c, 0.85)}${layer(800, '#15423a', 1)}`;
  } else if (style === 'water') {
    const ripples = Array.from({ length: 40 }, () => `<rect x="${n(r() * W)}" y="${n(520 + r() * 340)}" width="${n(40 + r() * 140)}" height="5" rx="3" fill="#ffffff" opacity="${(0.1 + r() * 0.35).toFixed(2)}"/>`).join('');
    scene = `<circle cx="900" cy="200" r="80" fill="${d}"/><path d="M0 500 C 250 420 420 470 640 450 S 1000 400 ${W} 470 L ${W} 520 L 0 520 Z" fill="#2f6b4f"/><rect y="500" width="${W}" height="400" fill="${c}" opacity="0.75"/>${ripples}`;
  } else if (style === 'bokeh') {
    scene = `<g filter="url(#blur)">${lights(46, c, 24, 90, H)}${lights(24, d, 10, 40, H)}</g><rect x="0" y="700" width="${W}" height="200" fill="#1c0f0a" opacity="0.85"/><ellipse cx="420" cy="700" rx="90" ry="26" fill="#f4e3cf"/><path d="M340 700 q10 120 80 120 t80 -120" fill="#e8d2b6"/><ellipse cx="820" cy="720" rx="70" ry="20" fill="#f4e3cf"/><path d="M758 720 q8 92 62 92 t62 -92" fill="#dcc3a3"/>`;
  } else {
    const hair = r() > 0.5 ? c : '#3d2b1f';
    scene = `<circle cx="600" cy="420" r="210" fill="${d}"/><path d="M370 420 a230 230 0 0 1 460 0 q-60 -90 -230 -110 q-170 20 -230 110z" fill="${hair}"/><path d="M250 900 q40 -230 350 -230 t350 230z" fill="${r() > 0.5 ? b : '#b8f36b'}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter></defs><rect width="${W}" height="${H}" fill="url(#g)"/>${scene}</svg>`;
}

export const dataImageUrl = (style: ArtStyle, seed: string) => `data:image/svg+xml,${encodeURIComponent(artSvg(style, seed))}`;

// ------------------------------------------------------------------ reference data (ids as in V1003/V1004)

const metro = (i: number, slug: string, name: string, nameLocal: string, lat: number, lng: number, status: City['status'] = 'live'): City => ({
  id: `c0000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
  slug, name, nameLocal, countryCode: 'IN', timezone: 'Asia/Kolkata', currency: 'INR', locale: 'en',
  center: { lat, lng }, radiusKm: 40, status,
});

export const CITIES: City[] = [
  metro(1, 'blr', 'Bengaluru', 'ಬೆಂಗಳೂರು', 12.9716, 77.5946),
  metro(2, 'bom', 'Mumbai', 'मुंबई', 19.076, 72.8777),
  metro(3, 'del', 'Delhi NCR', 'दिल्ली', 28.6139, 77.209),
  metro(4, 'hyd', 'Hyderabad', 'హైదరాబాద్', 17.385, 78.4867),
  metro(5, 'pnq', 'Pune', 'पुणे', 18.5204, 73.8567),
  metro(6, 'maa', 'Chennai', 'சென்னை', 13.0827, 80.2707),
  metro(7, 'ccu', 'Kolkata', 'কলকাতা', 22.5726, 88.3639),
  metro(8, 'amd', 'Ahmedabad', 'અમદાવાદ', 23.0225, 72.5714),
  metro(9, 'jai', 'Jaipur', 'जयपुर', 26.9124, 75.7873, 'coming_soon'),
  metro(10, 'cok', 'Kochi', 'കൊച്ചി', 9.9312, 76.2673, 'coming_soon'),
];

const category = (id: string, en: string, hi: string, icon: string, color: string): Category => ({ id, names: { en, hi }, icon, color });

export const CATEGORIES: Category[] = [
  category('music-concerts', 'Music & Concerts', 'संगीत और कॉन्सर्ट', 'music', '#8D75FF'),
  category('nightlife', 'Nightlife', 'नाइटलाइफ़', 'moon-star', '#202337'),
  category('food-cafes', 'Food & Cafes', 'खाना और कैफ़े', 'coffee', '#F59E0B'),
  category('comedy', 'Comedy', 'कॉमेडी', 'mic', '#EF6F6C'),
  category('sports-fitness', 'Sports & Fitness', 'खेल और फ़िटनेस', 'dumbbell', '#22A06B'),
  category('tech-startups', 'Technology & Startups', 'टेक और स्टार्टअप', 'cpu', '#3B82F6'),
  category('art-culture', 'Art & Culture', 'कला और संस्कृति', 'palette', '#D946A8'),
  category('travel-outdoors', 'Travel & Outdoors', 'यात्रा और आउटडोर', 'mountain', '#0E9F8E'),
  category('workshops', 'Workshops', 'वर्कशॉप', 'hammer', '#B45309'),
  category('networking', 'Networking', 'नेटवर्किंग', 'handshake', '#6366F1'),
  category('free-activities', 'Free Activities', 'मुफ़्त गतिविधियाँ', 'gift', '#84CC16'),
];

const interest = (id: string, categoryId: string, en: string, hi: string): Interest => ({ id, categoryId, names: { en, hi } });

export const INTERESTS: Interest[] = [
  interest('live-music', 'music-concerts', 'Live music', 'लाइव म्यूज़िक'),
  interest('indie-gigs', 'music-concerts', 'Indie gigs', 'इंडी गिग'),
  interest('rooftop-bars', 'nightlife', 'Rooftop bars', 'रूफ़टॉप बार'),
  interest('street-food', 'food-cafes', 'Street food', 'स्ट्रीट फ़ूड'),
  interest('specialty-coffee', 'food-cafes', 'Specialty coffee', 'स्पेशलिटी कॉफ़ी'),
  interest('brunch', 'food-cafes', 'Brunch', 'ब्रंच'),
  interest('standup', 'comedy', 'Stand-up', 'स्टैंड-अप'),
  interest('open-mic', 'comedy', 'Open mics', 'ओपन माइक'),
  interest('running', 'sports-fitness', 'Running', 'दौड़'),
  interest('badminton', 'sports-fitness', 'Badminton', 'बैडमिंटन'),
  interest('yoga', 'sports-fitness', 'Yoga', 'योग'),
  interest('startups', 'tech-startups', 'Startups', 'स्टार्टअप'),
  interest('ai-ml', 'tech-startups', 'AI & ML', 'एआई और एमएल'),
  interest('museums', 'art-culture', 'Museums & galleries', 'संग्रहालय और गैलरी'),
  interest('theatre', 'art-culture', 'Theatre', 'थिएटर'),
  interest('photography', 'art-culture', 'Photography', 'फ़ोटोग्राफ़ी'),
  interest('trekking', 'travel-outdoors', 'Trekking', 'ट्रेकिंग'),
  interest('pottery-crafts', 'workshops', 'Pottery & crafts', 'मिट्टी के बर्तन और शिल्प'),
  interest('board-games', 'networking', 'Board games', 'बोर्ड गेम'),
  interest('book-clubs', 'networking', 'Book clubs', 'बुक क्लब'),
];

const venueType = (id: string, categoryId: string | null, en: string, hi: string, icon: string): VenueType => ({ id, categoryId, names: { en, hi }, icon });

export const VENUE_TYPES: VenueType[] = [
  venueType('restaurant', 'food-cafes', 'Restaurant', 'रेस्तरां', 'utensils'),
  venueType('cafe', 'food-cafes', 'Cafe', 'कैफ़े', 'coffee'),
  venueType('bar', 'nightlife', 'Bar', 'बार', 'wine'),
  venueType('pub', 'nightlife', 'Pub', 'पब', 'beer'),
  venueType('brewery', 'nightlife', 'Brewery', 'ब्रुअरी', 'beer'),
  venueType('nightclub', 'nightlife', 'Nightclub', 'नाइटक्लब', 'music'),
  venueType('street_food', 'food-cafes', 'Street food', 'स्ट्रीट फ़ूड', 'soup'),
  venueType('dessert', 'food-cafes', 'Desserts & ice cream', 'मिठाई और आइसक्रीम', 'ice-cream-cone'),
  venueType('park', 'free-activities', 'Park', 'पार्क', 'trees'),
  venueType('garden', 'free-activities', 'Garden', 'बाग़', 'flower-2'),
  venueType('lake', 'travel-outdoors', 'Lake', 'झील', 'waves'),
  venueType('viewpoint', 'travel-outdoors', 'Viewpoint', 'व्यू पॉइंट', 'mountain'),
  venueType('museum', 'art-culture', 'Museum', 'संग्रहालय', 'landmark'),
  venueType('art_gallery', 'art-culture', 'Art gallery', 'कला दीर्घा', 'frame'),
  venueType('cinema', 'art-culture', 'Cinema', 'सिनेमा', 'clapperboard'),
  venueType('market', 'free-activities', 'Market', 'बाज़ार', 'shopping-basket'),
  venueType('bowling', 'sports-fitness', 'Bowling', 'बॉलिंग', 'target'),
  venueType('bookstore', 'networking', 'Bookstore', 'किताबों की दुकान', 'book-open'),
  venueType('other', null, 'Place', 'जगह', 'map-pin'),
];

export const META: MetaResponse = {
  cities: CITIES,
  categories: CATEGORIES,
  interests: INTERESTS,
  venueTypes: VENUE_TYPES,
  minAppVersion: { android: '1.0.0', ios: '1.0.0', web: '1.0.0' },
  features: {},
  webBaseUrl: 'http://localhost:3000',
};

// ------------------------------------------------------------------ dates (IST)

const IST_OFFSET_MIN = 330;

function istParts(now: Date) {
  const local = new Date(now.getTime() + IST_OFFSET_MIN * 60_000);
  return { y: local.getUTCFullYear(), m: local.getUTCMonth(), d: local.getUTCDate(), dow: local.getUTCDay() };
}

/** ISO instant for `days` from today (in India) at a local time. */
export function istAt(now: Date, days: number, hour: number, minute = 0): string {
  const p = istParts(now);
  return new Date(Date.UTC(p.y, p.m, p.d + days, hour, minute) - IST_OFFSET_MIN * 60_000).toISOString();
}

export function istDate(now: Date, days = 0): string {
  const p = istParts(now);
  return new Date(Date.UTC(p.y, p.m, p.d + days)).toISOString().slice(0, 10);
}

function daysUntil(now: Date, weekday: number): number {
  const diff = (weekday - istParts(now).dow + 7) % 7;
  return diff === 0 ? 7 : diff;
}

// ------------------------------------------------------------------ builder

const uid = (prefix: string, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function createFixtures({ imageUrl, now = new Date() }: FixtureOptions) {
  let imageCount = 0;
  const image = (style: ArtStyle, seed: string, color: string, alt: string, attribution: string | null = null): ImageRef => {
    const url = imageUrl(style, seed);
    return { id: uid('1', ++imageCount), urls: { sm: url, md: url, lg: url }, width: 1200, height: 900, color, alt, attribution };
  };

  const user = (n: number, username: string, displayName: string, portrait = true): UserSummary => ({
    id: uid('a', n),
    username,
    displayName,
    avatar: portrait ? { ...image('portrait', username, '#8d75ff', displayName), width: 900 } : null,
  });

  const users = {
    me: user(1, 'aarav', 'Aarav Sharma', false),
    aanya: user(2, 'aanya', 'Aanya Kapoor'),
    rohan: user(3, 'rohan.i', 'Rohan Iyer'),
    priya: user(4, 'priyanair', 'Priya Nair', false),
    kabir: user(5, 'kabir', 'Kabir Mehta'),
    meera: user(6, 'meera', 'मीरा दास', false),
    zoya: user(7, 'zoya', 'Zoya Khan'),
    dev: user(8, 'devp', 'Dev Patel', false),
  };
  const friendsList = [users.aanya, users.rohan, users.priya];

  const me: Me = {
    ...users.me,
    email: 'aarav@example.com',
    emailVerified: true,
    role: 'user',
    locale: 'en',
    cityId: CITIES[0]!.id,
    citySlug: 'blr',
    referralCode: 'AARAV7',
    interestIds: ['live-music', 'specialty-coffee', 'trekking', 'standup'],
    profile: { bio: 'Weekend wanderer. Coffee first.', website: null, instagramHandle: null, visibility: 'public', activityVisibility: 'followers', goingVisibility: 'followers', showAttended: true },
    onboardingDone: true,
    adultConfirmed: true,
    counts: { followers: 128, following: 96 },
    organizerIds: [],
  };

  const preferences: Preferences = {
    notifications: { follows: true, invites: true, plans: true, reminders: true, community: true, organizer: false, messages: true, going: true, email: false },
    units: 'metric',
  };

  const cat = (id: string) => {
    const c = CATEGORIES.find((x) => x.id === id)!;
    return { id: c.id, name: c.names.en, color: c.color, icon: c.icon };
  };

  let venueCount = 0;
  const venue = (
    slug: string, name: string, venueTypeId: string, locality: string, opts: Partial<VenueSummary> = {},
  ): VenueSummary => ({
    id: uid('b', ++venueCount),
    slug,
    citySlug: 'blr',
    name,
    locality,
    address: `${locality}, Bengaluru`,
    location: { lat: 12.9716 + venueCount * 0.004, lng: 77.5946 + venueCount * 0.003 },
    cover: null,
    categoryIds: [VENUE_TYPES.find((v) => v.id === venueTypeId)?.categoryId ?? 'free-activities'],
    kind: ['park', 'garden', 'lake', 'viewpoint'].includes(venueTypeId) ? 'outdoor' : 'venue',
    distanceKm: null,
    confidence: 'confirmed',
    upcomingCount: 0,
    venueType: venueTypeId,
    attribution: '© OpenStreetMap contributors',
    goingThisWeek: 0,
    ...opts,
  });

  const venues = {
    cubbon: venue('cubbon-park', 'Cubbon Park', 'park', 'Central Bengaluru', { goingThisWeek: 42, upcomingCount: 2, cover: image('hills', 'cubbon', '#4f9d7a', 'Trees and lawns at Cubbon Park', 'Sample artwork') }),
    monsoon: venue('monsoon-roasters', 'Monsoon Roasters', 'cafe', 'Indiranagar', { goingThisWeek: 18 }),
    banyan: venue('the-banyan-table', 'The Banyan Table', 'restaurant', 'Koramangala', { goingThisWeek: 9, cover: image('bokeh', 'banyan', '#7a3d22', 'Warm lights over a set table', 'Sample artwork') }),
    ulsoor: venue('ulsoor-lake', 'Ulsoor Lake', 'lake', 'Halasuru', { goingThisWeek: 15, upcomingCount: 1 }),
    lalbagh: venue('lalbagh-botanical-garden', 'Lalbagh Botanical Garden', 'garden', 'Mavalli', { goingThisWeek: 27, upcomingCount: 1 }),
    hopside: venue('hopside-brewhouse', 'Hopside Brewhouse', 'brewery', 'Indiranagar', { goingThisWeek: 31, upcomingCount: 1 }),
    gallery: venue('gallery-of-modern-art', 'Gallery of Modern Art', 'art_gallery', 'Vasanth Nagar', { goingThisWeek: 6 }),
    foodstreet: venue('vv-puram-food-street', 'VV Puram Food Street', 'street_food', 'Basavanagudi', { goingThisWeek: 23 }),
    books: venue('church-street-books', 'Church Street Books', 'bookstore', 'Church Street', { goingThisWeek: 4, confidence: 'demo', attribution: null }),
    bowl: venue('strike-zone-bowling', 'Strike Zone Bowling', 'bowling', 'Whitefield', { goingThisWeek: 2 }),
    nandi: venue('nandi-hills-viewpoint', 'Nandi Hills Viewpoint', 'viewpoint', 'Chikkaballapur', { goingThisWeek: 12, upcomingCount: 1 }),
  };

  let eventCount = 0;
  const event = (
    slug: string, title: string, categoryId: string, startsAt: string | null, v: VenueSummary | null, price: number | null,
    opts: Partial<EventCard> & { art?: [ArtStyle, string] } = {},
  ): EventCard => {
    const { art, ...rest } = opts;
    eventCount++;
    return {
      id: uid('e', eventCount),
      slug,
      citySlug: 'blr',
      title,
      category: cat(categoryId),
      startsAt,
      endsAt: startsAt ? new Date(Date.parse(startsAt) + 3 * 3_600_000).toISOString() : null,
      timezone: 'Asia/Kolkata',
      venue: v ? { id: v.id, slug: v.slug, name: v.name } : null,
      locationName: v ? null : 'Across the city',
      location: v?.location ?? null,
      distanceKm: null,
      price: price === null
        ? { isFree: false, min: null, max: null, currency: 'INR', label: 'Price on the door' }
        : price === 0
          ? { isFree: true, min: 0, max: 0, currency: 'INR', label: 'Free' }
          : { isFree: false, min: price, max: price, currency: 'INR', label: `₹${price.toLocaleString('en-IN')}` },
      cover: art ? image(art[0], slug, art[1], title, 'Sample artwork') : null,
      organizer: null,
      interestedCount: 24 + eventCount * 7,
      goingCount: 8 + eventCount * 3,
      saveCount: 5 + eventCount * 2,
      friendsGoing: { count: 0, sample: [] },
      confidence: 'confirmed',
      status: 'published',
      reasons: [],
      me: null,
      ...rest,
    };
  };

  const saturday = daysUntil(now, 6);
  const events = [
    event('sunset-sessions-indie-night', 'Sunset Sessions: Indie Night under the Trees', 'music-concerts', istAt(now, 0, 23, 0), venues.cubbon, 499, { art: ['stage', '#5a2a8c'], friendsGoing: { count: 2, sample: [users.aanya, users.rohan] }, goingCount: 182, reasons: ['Matches your interest in Live music'] }),
    event('open-mic-stand-up-evening', 'Open Mic and Stand-up Evening', 'comedy', istAt(now, 1, 20, 0), venues.hopside, 299, { art: ['dusk', '#c2577a'], friendsGoing: { count: 4, sample: [users.priya, users.kabir, users.zoya] } }),
    event('indiranagar-coffee-crawl', 'Indiranagar Coffee Crawl', 'food-cafes', istAt(now, saturday, 10, 0), venues.monsoon, 0, { art: ['bokeh', '#7a3d22'] }),
    event('nandi-hills-sunrise-trek', 'Nandi Hills Sunrise Trek', 'travel-outdoors', istAt(now, saturday + 1, 5, 0), venues.nandi, 899, { art: ['hills', '#4f9d7a'], confidence: 'demo' }),
    event('ai-builders-meetup', 'AI Builders Meetup: show what you made', 'tech-startups', istAt(now, 3, 18, 30), venues.monsoon, 0, { art: ['dusk', '#3b4f8c'] }),
    event('pottery-for-beginners', 'Pottery for Beginners', 'workshops', istAt(now, saturday, 15, 0), venues.gallery, 1200, { friendsGoing: { count: 1, sample: [users.meera] } }),
    event('sunday-run-club-ulsoor', 'Sunday Run Club around Ulsoor Lake', 'sports-fitness', istAt(now, saturday + 1, 6, 30), venues.ulsoor, 0, { art: ['water', '#1d5c7d'] }),
    event('lalbagh-flower-walk', 'A slow walk through Lalbagh', 'travel-outdoors', null, venues.lalbagh, 0, { confidence: 'suggestion', interestedCount: 0, goingCount: 0 }),
    event('rooftop-electronic-night', 'Rooftop Electronic Night', 'nightlife', istAt(now, 4, 21, 0), venues.hopside, 999, { art: ['stage', '#2a1650'], status: 'cancelled' }),
    event('board-games-and-chai', 'Board Games and Chai', 'networking', istAt(now, 0, 22, 30), venues.books, 150),
  ];

  const hangout = (v: VenueSummary, count: number, friends: UserSummary[], distanceKm: number | null = null): HangoutCard => ({
    ...v,
    distanceKm,
    going: { date: istDate(now), count, friends: { count: friends.length, sample: friends } },
  });
  const hangouts = [
    hangout(venues.cubbon, 14, [users.aanya, users.rohan]),
    hangout(venues.hopside, 11, [users.kabir]),
    hangout(venues.monsoon, 7, []),
    hangout(venues.foodstreet, 6, [users.priya]),
    hangout(venues.lalbagh, 5, []),
    hangout(venues.ulsoor, 3, []),
    hangout(venues.gallery, 1, []),
    hangout(venues.bowl, 0, []),
  ];

  const community = (n: number, slug: string, name: string, categoryId: string, members: number, opts: Partial<CommunitySummary> = {}): CommunitySummary => ({
    id: uid('d', n),
    slug,
    citySlug: 'blr',
    name,
    description: 'People who show up. New faces welcome every week.',
    cover: null,
    category: cat(categoryId),
    memberCount: members,
    visibility: 'public',
    joinPolicy: 'open',
    confidence: 'demo',
    me: null,
    memberSample: [users.aanya, users.kabir, users.zoya],
    ...opts,
  });
  const communities = [
    community(1, 'run-collective', 'Bengaluru Run Collective', 'sports-fitness', 1240, { cover: image('dusk', 'run', '#c2577a', 'Runners at dawn') }),
    community(2, 'indie-music-circle', 'Indie Music Circle', 'music-concerts', 860, { cover: image('stage', 'indie', '#5a2a8c', 'A small stage') }),
    community(3, 'weekend-trekkers', 'Weekend Trekkers', 'travel-outdoors', 2310),
    community(4, 'board-game-nights', 'Board Game Nights', 'networking', 96, { visibility: 'private', joinPolicy: 'approval' }),
  ];

  const plans: PlanSummary[] = [
    { id: uid('f', 1), title: 'Saturday brunch, somewhere green', timeLabel: 'Saturday late morning', startsAt: null, status: 'voting', memberCount: 5, optionCount: 3, host: users.aanya, cover: null, me: { role: 'member', status: 'joined' } },
    { id: uid('f', 2), title: 'Gig night after work', timeLabel: null, startsAt: istAt(now, 2, 19, 30), status: 'finalized', memberCount: 8, optionCount: 2, host: users.rohan, cover: null, me: { role: 'member', status: 'joined' } },
  ];

  const goingFor = (venueId: string, from = istDate(now), count = 14, viewer: 'anonymous' | 'me' = 'me'): VenueGoing => {
    const seed = hash(venueId);
    const start = Date.parse(`${from}T00:00:00Z`);
    return {
      venueId,
      timezone: 'Asia/Kolkata',
      days: Array.from({ length: count }, (_, i) => {
        const date = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
        const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
        const weekend = dow === 0 || dow === 5 || dow === 6;
        const base = (seed >>> (i % 16)) % (weekend ? 17 : 7);
        const total = i === 4 ? 0 : weekend ? base + 3 : base;
        const friends = viewer === 'me' && total > 2 ? friendsList.slice(0, (i % 3) + 1) : [];
        const people = [users.kabir, users.zoya, users.dev, users.meera].slice(0, Math.max(0, Math.min(total - friends.length, weekend ? 4 : 2)));
        return { date, count: Math.max(total, friends.length + people.length), friends, people, mine: null };
      }),
    };
  };

  const toDetail = (e: EventCard): EventDetail => {
    const v = Object.values(venues).find((x) => x.id === e.venue?.id) ?? null;
    return {
      ...e,
      description: 'An easy evening with good sound, friendly people and space to sit on the grass. Bring a mat if you like, and arrive a little early to find your group.\n\nFood stalls are open from 5 pm.',
      address: v?.address ?? null,
      images: e.cover ? [e.cover] : [],
      categories: [e.category],
      bookingUrl: e.price.isFree ? null : 'https://example.com/tickets',
      visibility: 'public',
      venueDetail: v,
      commentCount: 4,
      shareCount: 12,
      source: { name: 'Sample data', url: null },
      lastVerifiedAt: now.toISOString(),
      cancelledReason: e.status === 'cancelled' ? 'Heavy rain expected. A new date will follow.' : null,
      shareUrl: `http://localhost:3000/${e.citySlug}/events/${e.slug}`,
      canEdit: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      conversationId: null,
    };
  };

  const toVenueDetail = (v: VenueSummary): VenueDetail => ({
    ...v,
    description: v.venueType === 'park' ? 'Old rain trees, long walking paths and a bandstand. Busy on weekend mornings, quiet on weekday afternoons.' : null,
    images: v.cover ? [v.cover] : [],
    website: v.venueType === 'cafe' ? 'https://example.com' : null,
    instagramHandle: null,
    openingHours: v.kind === 'outdoor' ? { 'Mon-Sun': '06:00-18:00' } : { 'Mon-Fri': '11:00-23:00', 'Sat-Sun': '09:00-00:00' },
    organizers: [],
    upcoming: events.filter((e) => e.venue?.id === v.id && e.status === 'published'),
    canEdit: false,
    visitorPhotoIds: [],
  });

  const home = (citySlug: string, signedIn: boolean): HomeFeed => {
    const city = CITIES.find((c) => c.slug === citySlug) ?? CITIES[0]!;
    if (city.slug !== 'blr') {
      return { city, generatedAt: now.toISOString(), curatedOnly: true, sections: [{ id: 'categories', kind: 'categories', layout: 'chips', title: 'Browse by mood', subtitle: null, seeAll: null, items: CATEGORIES.map((c) => cat(c.id)) }] };
    }
    const published = events.filter((e) => e.status === 'published');
    const sections: HomeSection[] = [
      { id: 'featured', kind: 'events', layout: 'hero', title: 'Featured this week', subtitle: null, seeAll: null, items: published.slice(0, 4) },
      { id: 'categories', kind: 'categories', layout: 'chips', title: 'Browse by mood', subtitle: null, seeAll: null, items: CATEGORIES.map((c) => cat(c.id)) },
    ];
    if (signedIn) {
      sections.push({ id: 'your-plans-out', kind: 'going', layout: 'carousel', title: 'Your plans out', subtitle: 'Places you said you are going', seeAll: null, items: [{ venue: venues.cubbon, entry: { date: istDate(now, 1), window: 'evening', visibility: 'followers', note: null }, overlap: { count: 2, sample: [users.aanya, users.rohan] } }] });
      sections.push({ id: 'friends-going-out', kind: 'hangouts', layout: 'carousel', title: 'Friends going out', subtitle: 'This week', seeAll: '/explore?sort=going', items: hangouts.filter((h) => h.going.friends.count > 0) });
    }
    sections.push(
      { id: 'happening-today', kind: 'events', layout: 'list', title: 'Happening today', subtitle: null, seeAll: '/explore?when=today', items: [published[0]!, published[published.length - 1]!] },
      { id: 'popular-hangouts', kind: 'hangouts', layout: 'carousel', title: 'Popular hangouts', subtitle: 'Where people are heading', seeAll: '/explore?sort=popular', items: hangouts },
      { id: 'this-weekend', kind: 'events', layout: 'carousel', title: 'This weekend', subtitle: null, seeAll: '/explore?when=weekend', items: published.slice(2, 8) },
      { id: 'communities', kind: 'communities', layout: 'carousel', title: 'Communities to join', subtitle: null, seeAll: null, items: communities },
    );
    if (signedIn) sections.push({ id: 'spontaneous-plans', kind: 'plans', layout: 'carousel', title: 'Plans being made', subtitle: 'From people you follow', seeAll: null, items: plans });
    sections.push({ id: 'venues', kind: 'venues', layout: 'carousel', title: 'Places to know', subtitle: null, seeAll: null, items: [venues.banyan, venues.books, venues.nandi, venues.monsoon, venues.lalbagh] });
    return { city, generatedAt: now.toISOString(), sections, curatedOnly: false };
  };

  const notification = (n: number, type: AppNotification['type'], title: string, body: string | null, actor: UserSummary | null, minutesAgo: number, target: AppNotification['target'], read = false): AppNotification => ({
    id: uid('9', n),
    type,
    title,
    body,
    actor,
    target,
    createdAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
    readAt: read ? now.toISOString() : null,
  });
  const venueTarget = (v: VenueSummary): AppNotification['target'] => ({ kind: 'venue', id: v.id, citySlug: v.citySlug, slug: v.slug, username: null });
  const notifications: AppNotification[] = [
    notification(1, 'going_match', 'You and Aanya are both going to Cubbon Park on Saturday', 'Make it a plan?', users.aanya, 12, venueTarget(venues.cubbon)),
    notification(2, 'going_friend', 'Kabir is going to Hopside Brewhouse tomorrow', null, users.kabir, 95, venueTarget(venues.hopside)),
    notification(3, 'event_reminder', 'Sunset Sessions starts in 2 hours', 'Cubbon Park', null, 180, { kind: 'event', id: events[0]!.id, citySlug: 'blr', slug: events[0]!.slug, username: null }),
    notification(4, 'follow', 'Zoya Khan started following you', null, users.zoya, 60 * 26, { kind: 'user', id: users.zoya.id, citySlug: null, slug: null, username: 'zoya' }, true),
    notification(5, 'plan_vote', 'Rohan voted in “Saturday brunch, somewhere green”', null, users.rohan, 60 * 30, { kind: 'plan', id: plans[0]!.id, citySlug: null, slug: null, username: null }, true),
  ];

  return { users, me, preferences, venues, events, hangouts, communities, plans, notifications, goingFor, toDetail, toVenueDetail, home };
}

export type Fixtures = ReturnType<typeof createFixtures>;
