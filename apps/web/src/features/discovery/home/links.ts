/**
 * Where a home section's "See all" goes. The API names paths the web spells differently (`/hangouts?city=`, `/{city}/venues`,
 * `/me/going`); anything unknown is not linked, so there is never a dead link.
 */
export function seeAllHref(path: string | null): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  const [pathname = '', search = ''] = path.split('?');
  const params = new URLSearchParams(search);
  const rest = (p: URLSearchParams) => (p.size ? `?${p.toString().replace(/%2C/g, ',')}` : '');

  if (pathname === '/hangouts') {
    const city = params.get('city');
    if (!city || !/^[a-z0-9-]+$/.test(city)) return null;
    params.delete('city');
    return `/${city}/places${rest(params)}`;
  }
  if (pathname === '/me/going') return '/profile';
  const city = /^\/([a-z0-9-]+)\/(events|venues|communities)$/.exec(pathname);
  if (city) {
    const [, slug, kind] = city;
    if (kind === 'events') return `/${slug}/events${rest(params)}`;
    if (kind === 'venues') return `/${slug}/places${rest(params)}`;
    return '/communities';
  }
  if (pathname === '/explore' || pathname === '/communities' || pathname === '/plans') return path;
  return null;
}
