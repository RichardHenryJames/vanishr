type Ld = Record<string, unknown>;

const abs = (siteUrl: string, path: string) => new URL(path, siteUrl).toString();

/** schema.org/ItemList for a listing page; null when there is nothing to list. */
export function itemListLd(siteUrl: string, name: string, items: { name: string; path: string }[]): Ld | null {
  if (items.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    itemListElement: items.slice(0, 20).map((item, i) => ({ '@type': 'ListItem', position: i + 1, name: item.name, url: abs(siteUrl, item.path) })),
  };
}

/** Tells search engines how to search the site. */
export function websiteLd(siteUrl: string): Ld {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'IRL Around',
    url: abs(siteUrl, '/'),
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${abs(siteUrl, '/search')}?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}
