#!/usr/bin/env node
// Publishes an `expo export` directory to the self-hosted update server and verifies what the server then serves.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { call, expectOk, query } from './lib/api.mjs';
import { apiBase, CliError, DEFAULT_TOKEN_ENV, findCertificate, options, publisherToken, required, run } from './lib/cli.mjs';
import { gitCommit, loadExpoConfig, readExport } from './lib/export.mjs';
import { downloadAsset, fetchManifest, publicKeyFingerprint, verifySignature } from './lib/protocol.mjs';
import { createTar } from './lib/tar.mjs';

const USAGE = `Usage: node scripts/ota-self/publish.mjs --dir <expo export dir> --runtime <fingerprint> --channel <name>
         --platform android|ios|all --api <https base> [--message <text>] [--token-env ${DEFAULT_TOKEN_ENV}]
         [--project <expo app dir>] [--expo-config <json file>] [--no-expo-config] [--cert <certificate>]
         [--commit <sha>] [--by <label>] [--allow-unsigned] [--json]
Exit codes: 0 published and verified, 1 bad input, 2 refused by the server (nothing published), 3 published but not verified.`;

async function preflight(base, token, certificate, allowUnsigned) {
  const health = await call(base, '/v1/ota/health');
  if (!health.ok) throw new CliError(`The update server is not healthy (${health.status})`, 2);
  if (!health.json.signing) {
    if (!allowUnsigned) throw new CliError('The server has no signing key, so signed builds cannot use it (--allow-unsigned to publish anyway)', 2);
  } else if (certificate) {
    const expected = publicKeyFingerprint(certificate.certificate.publicKey);
    if (health.json.publicKeySha256 !== expected) {
      throw new CliError(`The server signs with a different key than ${certificate.path}; apps would reject its updates. Nothing was published.`, 2);
    }
  } else if (!allowUnsigned) {
    throw new CliError('No certificate to verify signatures with: pass --cert <certificate> (or --allow-unsigned)');
  }
  await expectOk(base, '/v1/ota/releases?limit=1', { token });
}

/** Asks for the update exactly as a device would and checks signature, identity and every asset hash. */
async function verifyRelease(base, release, certificate) {
  const client = { platform: release.platform, runtime: release.runtimeVersion, channel: release.channel, expectSignature: Boolean(certificate) };
  const served = await fetchManifest(base, client);
  if (served.status !== 200 || !served.manifest) throw new Error(`the manifest request answered ${served.status} without a manifest`);
  if (served.manifest.id !== release.id) throw new Error(`the server serves ${served.manifest.id}, not the release just published`);
  if (certificate) verifySignature(served.parts.find((part) => part.name === 'manifest'), certificate.certificate);
  const assets = [served.manifest.launchAsset, ...served.manifest.assets];
  for (let i = 0; i < assets.length; i += 6) await Promise.all(assets.slice(i, i + 6).map((asset) => downloadAsset(asset, release.platform)));
  const again = await fetchManifest(base, { ...client, currentUpdateId: release.id });
  if (again.directive?.type !== 'noUpdateAvailable') throw new Error('a device already on this release is not told that it is up to date');
  if (certificate) verifySignature(again.parts.find((part) => part.name === 'directive'), certificate.certificate);
  return assets.length;
}

await run(async () => {
  const args = options(
    {
      dir: { type: 'string' }, runtime: { type: 'string' }, channel: { type: 'string' }, platform: { type: 'string' }, message: { type: 'string' },
      api: { type: 'string' }, 'token-env': { type: 'string' }, project: { type: 'string' }, 'expo-config': { type: 'string' },
      'no-expo-config': { type: 'boolean' }, cert: { type: 'string' }, commit: { type: 'string' }, by: { type: 'string' },
      'allow-unsigned': { type: 'boolean' }, json: { type: 'boolean' },
    },
    USAGE,
  );
  const directory = resolve(required(args, 'dir'));
  const runtime = required(args, 'runtime');
  const channel = required(args, 'channel');
  const platform = required(args, 'platform');
  if (!['android', 'ios', 'all'].includes(platform)) throw new CliError('--platform must be android, ios or all');
  const base = apiBase(required(args, 'api'));
  const token = publisherToken(args['token-env']);
  const project = args.project ? resolve(args.project) : existsSync(join(dirname(directory), 'package.json')) ? dirname(directory) : undefined;
  const certificate = findCertificate(args.cert, project);
  const log = args.json ? () => {} : (line) => console.log(line);

  const expoConfig = args['no-expo-config'] ? null : loadExpoConfig({ directory, project, file: args['expo-config'] });
  const exported = readExport(directory, platform, expoConfig);
  await preflight(base, token, certificate, args['allow-unsigned']);

  log(`Uploading ${exported.fileCount} files (${(exported.size / 1048576).toFixed(1)} MB) for ${exported.platforms.join(' and ')}, channel ${channel}`);
  const path = `/v1/ota/publish${query({
    runtime, platform, channel,
    message: args.message?.slice(0, 500),
    commit: args.commit ?? gitCommit(project ?? directory),
    by: args.by,
  })}`;
  const result = await expectOk(base, path, { token, method: 'POST', body: createTar(exported.upload), contentType: 'application/x-tar' });
  for (const release of result.releases) log(`Published ${release.platform} release ${release.id}`);

  for (const release of result.releases) {
    try {
      const count = await verifyRelease(base, release, certificate);
      log(`Verified ${release.platform}: ${certificate ? 'signature, ' : ''}manifest and ${count} asset hashes`);
    } catch (error) {
      throw new CliError(
        `Published, but verification of ${release.platform} failed: ${error.message}. Roll back with: node scripts/ota-self/rollback.mjs --api ${base} --release ${release.id}`,
        3,
      );
    }
  }
  if (args.json) {
    console.log(JSON.stringify({ releases: result.releases, newAssets: result.newAssets, reusedAssets: result.reusedAssets, verified: true, signed: Boolean(certificate) }));
  } else {
    log(`Done: ${result.newAssets} new and ${result.reusedAssets} unchanged files${certificate ? '' : ' (signatures NOT verified)'}`);
  }
});
