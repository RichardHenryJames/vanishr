import type { City, LatLng } from '@irl/shared';

export interface MapStart {
  center: LatLng;
  zoom: number;
}

/** `?at=12.97,77.59&z=14`, or the city centre. Anything out of range is ignored. */
export function mapStart(city: Pick<City, 'center'>, at: string | undefined, z: string | undefined): MapStart {
  const [lat, lng] = at ? at.split(',').map(Number) : [];
  const valid = lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180;
  const zoom = z ? Number(z) : NaN;
  return {
    center: valid ? { lat, lng } : city.center,
    zoom: Number.isFinite(zoom) && zoom >= 3 && zoom <= 18 ? zoom : valid ? 14 : 11.5,
  };
}
