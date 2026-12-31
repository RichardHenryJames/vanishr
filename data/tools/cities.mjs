// Cities come from data/places/cities.json (also used by the fetcher and the places import). Onboarding a city is an entry
// there plus a curated list in tools/places/<slug>.json. Shared helpers for the curated-data tools live here too.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, TOOLS_DIR } from './lib.mjs';

const registry = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'places', 'cities.json'), 'utf8'));

export const CITIES = Object.fromEntries(registry.cities.map((c) => [c.slug, { ...c, countryCode: registry.countries[c.country]?.nominatimCode ?? c.country.toLowerCase() }]));

export const CATEGORIES = ['music-concerts', 'nightlife', 'food-cafes', 'comedy', 'sports-fitness', 'tech-startups', 'art-culture', 'travel-outdoors', 'workshops', 'networking', 'college-events', 'free-activities'];
export const KINDS = ['landmark', 'outdoor', 'venue'];
// irl.venue_types (V1004, V1801): the category each venue type belongs to.
export const TYPES = {
  restaurant: 'food-cafes', cafe: 'food-cafes', bar: 'nightlife', pub: 'nightlife', brewery: 'nightlife', nightclub: 'nightlife', fast_food: 'food-cafes',
  street_food: 'food-cafes', dessert: 'food-cafes', food_court: 'food-cafes', park: 'free-activities', garden: 'free-activities', lake: 'travel-outdoors',
  beach: 'travel-outdoors', viewpoint: 'travel-outdoors', trail: 'travel-outdoors', museum: 'art-culture', art_gallery: 'art-culture', theatre: 'art-culture',
  cinema: 'art-culture', heritage: 'art-culture', market: 'free-activities', mall: 'free-activities', bowling: 'sports-fitness', arcade: 'sports-fitness',
  sports_venue: 'sports-fitness', amusement: 'travel-outdoors', bookstore: 'networking', coworking: 'tech-startups', activity_centre: 'workshops',
  comedy_club: 'comedy', live_music: 'music-concerts', campus: 'college-events', other: null,
};

/** The kind a place of this type has unless the list says otherwise (as in the places import). */
export function defaultKind(type) {
  if (['park', 'garden', 'lake', 'beach', 'viewpoint', 'trail'].includes(type)) return 'outdoor';
  return type === 'heritage' || type === 'other' ? 'landmark' : 'venue';
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(a));
}

// Landmarks and venues must sit inside the city radius; outdoor day trips may be up to 120 km away (and never beyond 3 x radius, the API rule).
export function allowedKm(code, kind) {
  const r = CITIES[code].radiusKm;
  return kind === 'outdoor' ? Math.min(120, 3 * r) : r;
}

export const listFile = (code) => path.join(TOOLS_DIR, 'places', `${code}.json`);
export const geocodedFile = (code) => path.join(TOOLS_DIR, 'geocoded', `${code}.json`);

/** The cities that have a curated list. */
export function curatedCities() {
  return Object.keys(CITIES).filter((c) => fs.existsSync(listFile(c)));
}

export function loadPlaces(code) {
  return JSON.parse(fs.readFileSync(listFile(code), 'utf8')).map((p) => ({ ...p, kind: p.kind ?? defaultKind(p.type) }));
}
