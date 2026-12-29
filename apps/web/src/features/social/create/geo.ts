import type { City, LatLng } from '@irl/shared';

const inRange = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * Coordinates from what people actually paste: "12.9716, 77.5946", a Google Maps link (`@lat,lng`, `?q=lat,lng`,
 * `!3dLat!4dLng`) or an Apple Maps `ll=` link. Null when there are none.
 */
export function parseCoordinates(text: string): LatLng | null {
  const value = text.trim();
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+\.\d+),(-?\d+\.\d+)/,
    /^\(?\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*\)?$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      return inRange(lat, lng) ? { lat, lng } : null;
    }
  }
  return null;
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** The API accepts event places within three times the city radius of its centre. */
export function insideCity(point: LatLng, city: Pick<City, 'center' | 'radiusKm'>): boolean {
  return distanceKm(city.center, point) <= city.radiusKm * 3;
}

export const roundPoint = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 });
