#!/usr/bin/env node
// Behaves like expo-updates against a running server and checks every protocol rule. Needs no token and changes nothing.
import { call } from './lib/api.mjs';
import { apiBase, CliError, findCertificate, options, required, run } from './lib/cli.mjs';
import { downloadAsset, fetchManifest, publicKeyFingerprint, verifySignature } from './lib/protocol.mjs';

const USAGE = `Usage: node scripts/ota-self/verify-client.mjs --api <base> --runtime <fingerprint> [--platform android] [--channel production-play]
         [--cert <certificate>] [--expect update|rollback|none]
--expect fails the run unless the server offers that (default: whatever it offers is checked).`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
let passed = 0;
let failed = 0;

async function check(name, body) {
  try {
    await body();
    passed++;
    console.log(`PASS ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await run(async () => {
  const args = options(
    { api: { type: 'string' }, runtime: { type: 'string' }, platform: { type: 'string' }, channel: { type: 'string' }, cert: { type: 'string' }, expect: { type: 'string' } },
    USAGE,
  );
  const base = apiBase(required(args, 'api'));
  const runtime = required(args, 'runtime');
  const platform = args.platform ?? 'android';
  const channel = args.channel ?? 'production-play';
  const found = findCertificate(args.cert);
  if (!found) throw new CliError('Pass --cert <certificate>: the public certificate the app is built with');
  const { certificate } = found;
  const client = { platform, runtime, channel };
  const signedDirective = (reply, type) => {
    assert(reply.status === 200, `status ${reply.status}`);
    assert(reply.directive?.type === type, `expected ${type}, got ${reply.directive?.type ?? 'a manifest'}`);
    verifySignature(reply.parts.find((part) => part.name === 'directive'), certificate);
  };

  await check('health reports protocol 1 and the key of this certificate', async () => {
    const health = await call(base, '/v1/ota/health');
    assert(health.ok && health.json.status === 'ok', `status ${health.status}`);
    assert(health.json.protocol === 1, 'protocol is not 1');
    assert(health.json.publicKeySha256 === publicKeyFingerprint(certificate.publicKey), 'the server signs with another key');
  });

  const reply = await fetchManifest(base, client);
  const offered = reply.manifest ? 'update' : reply.directive?.type === 'rollBackToEmbedded' ? 'rollback' : 'none';
  console.log(`Server offers: ${offered}${reply.manifest ? ` ${reply.manifest.id}` : ''}`);

  await check('manifest response headers follow the protocol', () => {
    assert(reply.status === 200, `status ${reply.status}`);
    assert(reply.headers.get('content-type')?.startsWith('multipart/mixed'), 'not multipart/mixed');
    assert(reply.headers.get('expo-protocol-version') === '1', 'expo-protocol-version');
    assert(reply.headers.get('expo-sfv-version') === '0', 'expo-sfv-version');
    assert(reply.headers.get('cache-control') === 'private, max-age=0', 'cache-control');
    assert(reply.headers.get('expo-manifest-filters') === `channel="${channel}"`, 'expo-manifest-filters');
    assert(reply.headers.get('expo-server-defined-headers') !== null, 'expo-server-defined-headers');
    assert(reply.parts.length === 1, 'expected exactly one part');
  });
  await check('the part is signed with the embedded certificate', () => verifySignature(reply.parts[0], certificate));
  if (args.expect) await check(`the server offers ${args.expect}`, () => assert(offered === args.expect, `it offers ${offered}`));

  if (offered === 'update') {
    const manifest = reply.manifest;
    await check('manifest fields', () => {
      assert(UUID.test(manifest.id), 'id is not a lowercase UUID');
      assert(INSTANT.test(manifest.createdAt), 'createdAt is not an ISO instant');
      assert(manifest.runtimeVersion === runtime, 'runtimeVersion');
      assert(manifest.metadata?.channel === channel, 'metadata.channel does not match the filter');
      for (const asset of [manifest.launchAsset, ...manifest.assets]) {
        assert(asset.url?.startsWith('http') && asset.hash?.length === 43 && asset.key && asset.contentType, `incomplete asset ${asset.key}`);
      }
      for (const asset of manifest.assets) assert(typeof asset.fileExtension === 'string', `asset ${asset.key} has no fileExtension`);
      assert(manifest.extra?.expoClient !== undefined, 'extra.expoClient is missing (Constants.expoConfig would be empty)');
    });
    await check(`all ${manifest.assets.length + 1} assets download with matching hashes and immutable headers`, async () => {
      for (const asset of [manifest.launchAsset, ...manifest.assets]) {
        const { response, bytes } = await downloadAsset(asset, platform);
        assert(response.headers.get('content-type')?.startsWith(asset.contentType), `content type of ${asset.key}`);
        assert(response.headers.get('cache-control') === 'public, max-age=31536000, immutable', 'cache-control');
        assert(response.headers.get('x-content-type-options') === 'nosniff', 'nosniff');
        if (!response.headers.get('content-encoding')) assert(Number(response.headers.get('content-length')) === bytes.length, `content length of ${asset.key}`);
      }
    });
    await check('a cached asset is revalidated with 304', async () => {
      const response = await fetch(manifest.launchAsset.url, { headers: { 'If-None-Match': `"${manifest.launchAsset.hash}"` } });
      assert(response.status === 304, `status ${response.status}`);
    });
    await check('a device running this update is told there is none', async () =>
      signedDirective(await fetchManifest(base, { ...client, currentUpdateId: manifest.id }), 'noUpdateAvailable'));
    await check('an update that failed to launch is not offered again', async () =>
      signedDirective(await fetchManifest(base, { ...client, failedIds: [manifest.id] }), 'noUpdateAvailable'));
    await check('a JSON-only client gets the same manifest, signed in a header', async () => {
      const json = await fetchManifest(base, { ...client, accept: 'application/expo+json,application/json' });
      assert(json.status === 200 && json.manifest?.id === manifest.id, `status ${json.status}`);
      verifySignature(json.parts[0], certificate);
    });
  }
  if (offered === 'rollback') {
    await check('rollBackToEmbedded has a commit time', () => assert(INSTANT.test(reply.directive.parameters?.commitTime), 'commitTime'));
    await check('a device on the embedded update is told there is nothing to do', async () => {
      const embedded = '11111111-1111-4111-8111-111111111111';
      signedDirective(await fetchManifest(base, { ...client, currentUpdateId: embedded, embeddedUpdateId: embedded }), 'noUpdateAvailable');
    });
  }

  await check('no signature unless the client asks for one', async () => {
    const unsigned = await fetchManifest(base, { ...client, expectSignature: false });
    assert(unsigned.parts.length === 1 && !unsigned.parts[0].headers['expo-signature'], 'signed without being asked');
  });
  await check('an unknown runtime version gets no update', async () =>
    signedDirective(await fetchManifest(base, { ...client, runtime: `${runtime.slice(0, 100)}-unknown` }), 'noUpdateAvailable'));
  await check('an unknown channel gets no update', async () =>
    signedDirective(await fetchManifest(base, { ...client, channel: 'no-such-channel' }), 'noUpdateAvailable'));
  await check('malformed requests are refused', async () => {
    for (const [change, status] of [[{ platform: null }, 400], [{ platform: 'web' }, 400], [{ runtime: null }, 400], [{ protocol: null }, 400], [{ protocol: '0' }, 406]]) {
      const bad = await fetchManifest(base, { ...client, ...change });
      assert(bad.status === status, `${JSON.stringify(change)} answered ${bad.status}, expected ${status}`);
    }
  });
  await check('asset paths cannot be used to reach other files', async () => {
    for (const path of ['..%2F..%2Fapplication.yml', '%2e%2e%2f%2e%2e%2fetc%2fpasswd', '..', 'A'.repeat(43), 'metadata.json']) {
      const response = await fetch(`${base}/v1/ota/assets/${path}`);
      assert([400, 401, 404].includes(response.status), `${path} answered ${response.status}`);
      await response.arrayBuffer();
    }
  });
  await check('publisher endpoints refuse requests without the token', async () => {
    assert((await call(base, '/v1/ota/releases')).status === 401, 'list');
    assert((await call(base, '/v1/ota/releases', { token: 'wrong' })).status === 401, 'list with a wrong token');
  });

  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 3;
});
