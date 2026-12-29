// City reference data (centres and radii from irl.cities, migrations V1003/V1005) and helpers shared by the curated-data tools.
import fs from 'node:fs';
import path from 'node:path';
import { TOOLS_DIR } from './lib.mjs';

export const CITIES = {
  blr: { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, radiusKm: 40, pinZone: '5' },
  bom: { name: 'Mumbai', lat: 19.076, lng: 72.8777, radiusKm: 45, pinZone: '4' },
  del: { name: 'Delhi NCR', lat: 28.6139, lng: 77.209, radiusKm: 60, pinZone: '1' },
  hyd: { name: 'Hyderabad', lat: 17.385, lng: 78.4867, radiusKm: 40, pinZone: '5' },
  pnq: { name: 'Pune', lat: 18.5204, lng: 73.8567, radiusKm: 35, pinZone: '4' },
  maa: { name: 'Chennai', lat: 13.0827, lng: 80.2707, radiusKm: 40, pinZone: '6' },
  ccu: { name: 'Kolkata', lat: 22.5726, lng: 88.3639, radiusKm: 40, pinZone: '7' },
  amd: { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714, radiusKm: 35, pinZone: '3' },
};

export const CATEGORIES = ['music-concerts', 'nightlife', 'food-cafes', 'comedy', 'sports-fitness', 'tech-startups', 'art-culture', 'travel-outdoors', 'workshops', 'networking', 'college-events', 'free-activities'];
export const KINDS = ['landmark', 'outdoor', 'venue'];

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

export function loadPlaces(code) {
  return JSON.parse(fs.readFileSync(path.join(TOOLS_DIR, 'places', `${code}.json`), 'utf8'));
}
