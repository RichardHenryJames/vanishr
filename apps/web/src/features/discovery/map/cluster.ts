/**
 * Screen-space clustering for the map pins. Up to a few hundred points, so a greedy pass is plenty: points arrive ranked, the
 * first one of a group seeds it, and later points within `radius` pixels at the current zoom join it.
 */
export interface GeoPoint {
  id: string;
  lat: number;
  lng: number;
}

export interface Cluster<T extends GeoPoint> {
  /** Id of the seed point: stable across zoom levels, so markers keep their identity. */
  key: string;
  lat: number;
  lng: number;
  items: T[];
}

/** World size in pixels at a zoom level (MapLibre uses 512 px tiles). */
export function project(lat: number, lng: number, zoom: number): [number, number] {
  const size = 512 * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

export function clusterPoints<T extends GeoPoint>(points: readonly T[], zoom: number, radius = 48): Cluster<T>[] {
  const seeds: { x: number; y: number; cluster: Cluster<T> }[] = [];
  for (const point of points) {
    const [x, y] = project(point.lat, point.lng, zoom);
    const hit = seeds.find((s) => Math.hypot(s.x - x, s.y - y) <= radius);
    if (hit) hit.cluster.items.push(point);
    else seeds.push({ x, y, cluster: { key: point.id, lat: point.lat, lng: point.lng, items: [point] } });
  }
  return seeds.map(({ cluster }) => {
    if (cluster.items.length === 1) return cluster;
    const n = cluster.items.length;
    return { ...cluster, lat: cluster.items.reduce((s, p) => s + p.lat, 0) / n, lng: cluster.items.reduce((s, p) => s + p.lng, 0) / n };
  });
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** `west,south,east,north` as the API expects it, clamped to the valid range. */
export function bboxParam({ west, south, east, north }: Bounds): string {
  const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
  return [clamp(west, 180), clamp(south, 90), clamp(east, 180), clamp(north, 90)].map((v) => v.toFixed(5)).join(',');
}

/** A box of roughly `km` kilometres around a point, used before the map has reported its real bounds. */
export function boundsAround(center: { lat: number; lng: number }, km: number): Bounds {
  const dLat = km / 111;
  const dLng = km / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  return { west: center.lng - dLng, south: center.lat - dLat, east: center.lng + dLng, north: center.lat + dLat };
}
