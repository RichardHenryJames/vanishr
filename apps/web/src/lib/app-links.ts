/**
 * Android App Links and iOS Universal Links files. Both return null unless real values are configured: a made-up fingerprint or
 * team id would be worse than a 404. The paths mirror `linkPaths` in `apps/mobile/app.config.ts`.
 */
export const APP_LINK_PATHS = ['/*/events/*', '/*/venues/*', '/*/communities/*', '/p/*', '/u/*', '/o/*', '/collections/*'];

const SHA256_FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const APPLE_TEAM_ID = /^[A-Z0-9]{10}$/;

export function assetLinks(androidPackage: string, certificates: string | null) {
  const fingerprints = (certificates ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => SHA256_FINGERPRINT.test(value));
  if (fingerprints.length === 0) return null;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: androidPackage, sha256_cert_fingerprints: fingerprints },
    },
  ];
}

export function appleAppSiteAssociation(teamId: string | null, bundleId: string) {
  if (!teamId || !APPLE_TEAM_ID.test(teamId)) return null;
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${bundleId}`],
          // First match wins, so the image routes are excluded before the page patterns that would also match them.
          components: [{ '/': '/og/*', exclude: true }, ...APP_LINK_PATHS.map((path) => ({ '/': path }))],
        },
      ],
    },
  };
}

export function linkFileResponse(body: object | null): Response {
  if (!body) return new Response('Not found', { status: 404 });
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
