import type { City, LatLng } from '@irl/shared';

/** Great-circle distance in kilometres. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The nearest live city, if `at` is within its radius or `maxKm` of its centre; used only in the browser, never sent anywhere. */
export function nearestCity(cities: City[], at: LatLng, maxKm = 100): City | null {
  let best: City | null = null;
  let bestKm = Infinity;
  for (const city of cities) {
    if (city.status !== 'live') continue;
    const km = distanceKm(city.center, at);
    if (km < bestKm) {
      best = city;
      bestKm = km;
    }
  }
  return best && bestKm <= Math.max(maxKm, best.radiusKm) ? best : null;
}
