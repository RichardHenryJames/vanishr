#!/usr/bin/env node
/**
 * The guarded over-the-air publisher (adapted from RefOpen's ota-gate). Every command runs with the environment a binary of the
 * chosen profile is built with (scripts/release-env.cjs), so the exported JavaScript and the runtime match that binary.
 *
 *   node scripts/ota-gate.cjs fingerprint
 *   node scripts/ota-gate.cjs export <dir>
 *   node scripts/ota-gate.cjs publish <dir> <expectedRuntime> "<message>"
 *   node scripts/ota-gate.cjs readback <runtime> [--expect <updateId>]
 *
 * Options: --profile production-play (default) | production-apk | preview | development, --provider self|eas, --env-file <file>,
 *   --allow-env-change (the environment differs from the one the binary was built with, on purpose),
 *   --allow-dirty (preview and development channels only).
 *
 * publish refuses unless: the fingerprint equals <expectedRuntime>, <dir> was exported by this script with the same environment,
 * ota-runtimes.json lists the runtime for the channel, and the bundle tree is committed. It reports success only after reading
 * the update back from the server exactly as a device would. Exit code 0 means done; anything else means nothing to trust.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { X509Certificate } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const lib = require('./release-env.cjs');

const USAGE = 'usage: ota-gate.cjs fingerprint | export <dir> | publish <dir> <expectedRuntime> "<message>" | readback <runtime> [--expect <id>]';
const EXPORT_MARKER = 'ota-export.json';
const STORE_CHANNELS = ['production-play', 'production'];

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { profile: 'production-play', allowEnvChange: false, allowDirty: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => argv[++i] ?? fail(`${arg} needs a value`);
    if (arg === '--profile') options.profile = value();
    else if (arg === '--provider') options.provider = value();
    else if (arg === '--env-file') options.envFile = value();
    else if (arg === '--expect') options.expect = value();
    else if (arg === '--allow-env-change') options.allowEnvChange = true;
    else if (arg === '--allow-dirty') options.allowDirty = true;
    else if (arg.startsWith('--')) fail(`unknown option ${arg}\n${USAGE}`);
    else positional.push(arg);
  }
  return { command: positional.shift(), positional, options };
}

function context(options) {
  const info = lib.profileInfo(options.profile);
  const env = lib.releaseEnv({ profile: options.profile, provider: options.provider, envFile: options.envFile });
  const provider = env.IRL_UPDATES_PROVIDER;
  if (provider !== 'self' && provider !== 'eas') fail(`IRL_UPDATES_PROVIDER must be self or eas, got "${provider}"`);
  return { env, provider, channel: info.channel, profile: options.profile, store: STORE_CHANNELS.includes(info.channel) };
}

function doExport(dir, ctx) {
  const out = path.resolve(dir);
  const runtime = lib.resolveRuntime(ctx.env);
  if (fs.existsSync(out) && !fs.existsSync(path.join(out, EXPORT_MARKER)) && fs.readdirSync(out).length > 0) {
    fail(`${out} is not empty and was not made by ota-gate: choose another directory.`);
  }
  fs.rmSync(out, { recursive: true, force: true });
  lib.runBin('expo', ['export', '--platform', 'android', '--max-workers', '2', '--output-dir', out], ctx.env);

  const metadata = JSON.parse(fs.readFileSync(path.join(out, 'metadata.json'), 'utf8'));
  const bundle = path.join(out, metadata.fileMetadata.android.bundle.replace(/\\/g, '/'));
  const text = fs.readFileSync(bundle).toString('latin1');
  if (ctx.store) {
    if (text.includes('irl-fixture')) fail('Sample fixtures are in a production bundle. Nothing to publish.');
    if (text.includes('http://10.0.2.2')) fail('A development API address is in a production bundle.');
  }
  const api = (ctx.env.EXPO_PUBLIC_API_URL || '').replace(/\/+$/, '');
  if (api && api !== 'mock' && !text.includes(api)) fail('EXPO_PUBLIC_API_URL is not in the bundle: the export did not use this environment.');

  const environment = lib.envFingerprint(ctx.env);
  const marker = {
    profile: ctx.profile, provider: ctx.provider, channel: ctx.channel, runtime, envHash: environment.hash, envNames: environment.names,
    commit: lib.git(['rev-parse', 'HEAD']), dirty: lib.dirtyBundleFiles() !== '', exportedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(out, EXPORT_MARKER), `${JSON.stringify(marker, null, 2)}\n`);
  console.log(`exported ${out}`);
  console.log(`runtime ${runtime}`);
  return marker;
}

/** The runtime must belong to a binary that was actually built for this channel, with a matching environment. */
function checkKnownRuntime(runtime, ctx, allowEnvChange) {
  const entry = lib.readRuntimes().runtimes.find((r) => r.runtime === runtime && r.channel === ctx.channel && r.provider === ctx.provider);
  if (!entry) {
    fail(`runtime ${runtime} is not listed in ota-runtimes.json for channel ${ctx.channel} (${ctx.provider}). ` +
      'An update only reaches binaries with that exact runtime: build (scripts/build-aab-local.cjs) before publishing.');
  }
  const environment = lib.envFingerprint(ctx.env);
  if (entry.envHash && entry.envHash !== environment.hash) {
    const added = environment.names.filter((n) => !(entry.envNames || []).includes(n));
    const removed = (entry.envNames || []).filter((n) => !environment.names.includes(n));
    const detail = `added: ${added.join(', ') || '-'}; removed: ${removed.join(', ') || '-'}; otherwise some value changed`;
    if (!allowEnvChange) fail(`The environment differs from the one the ${entry.version} (${entry.versionCode}) binary was built with (${detail}). Use the same env file, or pass --allow-env-change if the change is intended.`);
    console.warn(`WARNING: publishing with a changed environment (${detail}).`);
  }
  return entry;
}

function certificateFor(config) {
  const file = config.updates?.codeSigningCertificate;
  if (!file) return null;
  return new X509Certificate(fs.readFileSync(path.resolve(lib.mobileRoot, file)));
}

/** Asks the update server what a device with this runtime and channel is offered right now. */
async function served(ctx, config, runtime) {
  if (ctx.provider === 'eas') {
    const projectId = config.extra?.eas?.projectId;
    const response = await fetch(`https://u.expo.dev/${projectId}`, {
      headers: { 'expo-platform': 'android', 'expo-runtime-version': runtime, 'expo-channel-name': ctx.channel, 'expo-protocol-version': '1', accept: 'multipart/mixed,application/expo+json' },
    });
    const body = response.status === 200 ? await response.text() : '';
    const id = body.match(/"id"\s*:\s*"([0-9a-f-]{36})"/)?.[1] ?? null;
    return { status: response.status, id, verified: false, has: (updateId) => body.includes(updateId) };
  }
  const protocol = await import(pathToFileURL(path.join(lib.repoRoot, 'scripts', 'ota-self', 'lib', 'protocol.mjs')).href);
  const certificate = certificateFor(config);
  const reply = await protocol.fetchManifest(lib.otaApiOrigin(ctx.env, config), {
    platform: 'android', runtime, channel: ctx.channel, expectSignature: Boolean(certificate),
  });
  if (certificate && reply.parts.length) protocol.verifySignature(reply.parts[0], certificate);
  const id = reply.manifest?.id ?? null;
  return { status: reply.status, id, directive: reply.directive?.type ?? null, verified: Boolean(certificate), has: (updateId) => id === updateId };
}

function publishSelf(ctx, config, dir, runtime, message) {
  if (!ctx.env.IRL_OTA_PUBLISH_TOKEN) fail('Set IRL_OTA_PUBLISH_TOKEN (the publisher token of the update server).');
  const script = path.join(lib.repoRoot, 'scripts', 'ota-self', 'publish.mjs');
  const args = [script, '--dir', dir, '--runtime', runtime, '--channel', ctx.channel, '--platform', 'android', '--api', lib.otaApiOrigin(ctx.env, config),
    '--message', message, '--project', lib.mobileRoot, '--by', os.userInfo().username, '--json'];
  const result = spawnSync(process.execPath, args, { cwd: lib.repoRoot, env: ctx.env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) fail(`publish.mjs failed with exit code ${result.status}${result.status === 3 ? ' (published but NOT verified: roll back)' : ''}`);
  const json = JSON.parse(result.stdout.trim().split(/\r?\n/).pop());
  return { id: json.releases[0].id, group: json.releases[0].groupId ?? null };
}

function publishEas(ctx, dir, runtime, message) {
  const environment = ctx.store ? 'production' : ctx.profile;
  const result = lib.easCli(['update', '--branch', ctx.channel, '--platform', 'android', '--environment', environment,
    '--input-dir', dir, '--skip-bundler', '--message', message, '--non-interactive', '--json'], ctx.env);
  if (result.status !== 0) fail(`eas update failed\n${(result.stderr || '').slice(-3000)}\n${(result.stdout || '').slice(-3000)}`);
  const update = JSON.parse(result.stdout.slice(result.stdout.indexOf('[')))[0];
  if (update.runtimeVersion !== runtime) {
    console.error(`WRONG RUNTIME ${update.runtimeVersion} (expected ${runtime}): deleting group ${update.group}`);
    lib.easCli(['update:delete', update.group, '--non-interactive'], ctx.env);
    fail('The update was deleted. Check that the environment matches the build.');
  }
  return { id: update.id, group: update.group };
}

async function publish(dir, expected, message, ctx, options) {
  if (!/^[a-f0-9]{40,64}$/.test(expected || '')) fail(`publish needs the expected runtime\n${USAGE}`);
  if (!message || message.length > 500) fail('publish needs a message of 1 to 500 characters');
  const out = path.resolve(dir);
  const markerFile = path.join(out, EXPORT_MARKER);
  if (!fs.existsSync(markerFile)) fail(`${out} was not made by "ota-gate.cjs export".`);
  const marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));

  const runtime = lib.resolveRuntime(ctx.env);
  if (runtime !== expected) fail(`REFUSING: the fingerprint is ${runtime}, not the expected ${expected} (a native change needs a store build).`);
  if (marker.runtime !== runtime || marker.channel !== ctx.channel || marker.provider !== ctx.provider) {
    fail('The export was made for another runtime, channel or provider: export again.');
  }
  if (marker.envHash !== lib.envFingerprint(ctx.env).hash) fail('The environment changed since the export: export again.');
  checkKnownRuntime(runtime, ctx, options.allowEnvChange);
  const dirty = marker.dirty || lib.dirtyBundleFiles() !== '';
  if (dirty && (ctx.store || !options.allowDirty)) fail('apps/mobile or packages/shared has uncommitted changes (or had them at export): commit and export again.');
  if (marker.commit !== lib.git(['rev-parse', 'HEAD'])) fail('HEAD moved since the export: export again.');

  const config = lib.publicConfig(ctx.env);
  const before = await served(ctx, config, runtime).catch(() => null);
  console.log(`serving before: ${before?.id ?? before?.directive ?? 'nothing'}`);
  const published = ctx.provider === 'eas' ? publishEas(ctx, out, runtime, message) : publishSelf(ctx, config, out, runtime, message);

  const after = await served(ctx, config, runtime);
  if (!after.has(published.id)) fail(`Published ${published.id} but the server serves ${after.id ?? after.status} for this runtime and channel. Investigate and roll back.`);

  const record = { ...published, runtime, channel: ctx.channel, provider: ctx.provider, previous: before?.id ?? null, commit: marker.commit, message, publishedAt: new Date().toISOString() };
  fs.mkdirSync(path.join(lib.mobileRoot, '.irl-local'), { recursive: true });
  fs.appendFileSync(path.join(lib.mobileRoot, '.irl-local', 'ota-publishes.jsonl'), `${JSON.stringify(record)}\n`);
  console.log(`PUBLISHED AND VERIFIED ${published.id} on ${ctx.channel}${after.verified ? ' (signature checked)' : ''}`);
  console.log(JSON.stringify(record));
}

async function readback(runtime, ctx, options) {
  if (!runtime) fail(`readback needs a runtime\n${USAGE}`);
  const config = lib.publicConfig(ctx.env);
  const reply = await served(ctx, config, runtime);
  console.log(`channel ${ctx.channel}, runtime ${runtime}: HTTP ${reply.status}, update ${reply.id ?? reply.directive ?? 'none'}`);
  if (options.expect && !reply.has(options.expect)) fail(`expected ${options.expect}`);
}

async function main() {
  const { command, positional, options } = parseArgs(process.argv.slice(2));
  if (!['fingerprint', 'export', 'publish', 'readback'].includes(command)) fail(USAGE);
  const ctx = context(options);
  if (command === 'fingerprint') console.log(lib.resolveRuntime(ctx.env));
  else if (command === 'export') doExport(positional[0] ?? fail(`export needs a directory\n${USAGE}`), ctx);
  else if (command === 'publish') await publish(positional[0] ?? fail(USAGE), positional[1], positional[2], ctx, options);
  else await readback(positional[0], ctx, options);
}

main().catch((error) => fail(error.message));
