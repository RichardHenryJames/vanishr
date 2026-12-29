import 'server-only';

/**
 * Runtime environment for the server. The public values are read with a computed key on purpose: Next.js inlines
 * literal `process.env.NEXT_PUBLIC_*` reads at build time, which would freeze the container image to one environment.
 * Reading them at request time lets one public image run anywhere; the browser receives them through ConfigProvider.
 */
const read = (name: string): string | undefined => {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
};

const stripSlash = (url: string) => url.replace(/\/+$/, '');

export interface ServerEnv {
  siteUrl: string;
  apiUrl: string;
  apiInternalUrl: string;
  /** Shared with the API so it trusts the visitor address this server forwards (rate limits). */
  apiProxySecret: string | null;
  googleClientId: string | null;
  appleClientId: string | null;
  mapStyleUrl: string;
  androidCertSha256: string | null;
  appleTeamId: string | null;
  androidPackage: string;
  iosBundleId: string;
  designGalleryEnabled: boolean;
  allowInsecureCookies: boolean;
}

export function serverEnv(): ServerEnv {
  const apiUrl = stripSlash(read('NEXT_PUBLIC_API_URL') ?? 'http://localhost:8080');
  return {
    siteUrl: stripSlash(read('NEXT_PUBLIC_SITE_URL') ?? 'http://localhost:3000'),
    apiUrl,
    apiInternalUrl: stripSlash(read('API_INTERNAL_URL') ?? apiUrl),
    apiProxySecret: read('API_PROXY_SECRET') ?? null,
    googleClientId: read('NEXT_PUBLIC_GOOGLE_CLIENT_ID') ?? null,
    appleClientId: read('NEXT_PUBLIC_APPLE_CLIENT_ID') ?? null,
    mapStyleUrl: read('NEXT_PUBLIC_MAP_STYLE_URL') ?? 'https://tiles.openfreemap.org/styles/liberty',
    androidCertSha256: read('IRL_ANDROID_CERT_SHA256') ?? null,
    appleTeamId: read('IRL_APPLE_TEAM_ID') ?? null,
    androidPackage: read('IRL_ANDROID_PACKAGE') ?? 'app.vanishr.android',
    iosBundleId: read('IRL_IOS_BUNDLE_ID') ?? 'app.irlaround.ios',
    designGalleryEnabled: process.env.NODE_ENV !== 'production' || read('IRL_ENABLE_DESIGN_GALLERY') === 'true',
    allowInsecureCookies: process.env.NODE_ENV !== 'production' && read('IRL_ALLOW_INSECURE_COOKIES') === 'true',
  };
}
