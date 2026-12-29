#!/usr/bin/env node
/**
 * Rolls back a bad over-the-air update on one channel and runtime, then reads back what devices are now offered.
 *
 *   node scripts/ota-rollback.cjs --profile production-play --runtime <fp> [--mode previous|embedded] [--provider self|eas]
 *        [--env-file <file>] [--group <eas group id>] [--message "..."] [--yes]
 *
 * previous (default): serve the release before the bad one again. embedded: devices go back to the bundle inside the app.
 * Production channels ask for a typed "yes" unless --yes is given. Self-hosted rollbacks use scripts/ota-self/rollback.mjs
 * (needs IRL_OTA_PUBLISH_TOKEN); with EAS, "previous" republishes --group and "embedded" uses roll-back-to-embedded.
 */
const path = require('node:path');
const readline = require('node:readline/promises');
const { spawnSync } = require('node:child_process');
const lib = require('./release-env.cjs');

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { profile: 'production-play', mode: 'previous', yes: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => argv[++i] ?? fail(`${arg} needs a value`);
    if (arg === '--profile') options.profile = value();
    else if (arg === '--runtime') options.runtime = value();
    else if (arg === '--mode') options.mode = value();
    else if (arg === '--provider') options.provider = value();
    else if (arg === '--env-file') options.envFile = value();
    else if (arg === '--group') options.group = value();
    else if (arg === '--message') options.message = value();
    else if (arg === '--yes') options.yes = true;
    else fail(`unknown option ${arg}`);
  }
  if (!/^[a-f0-9]{40,64}$/.test(options.runtime || '')) fail('--runtime <fingerprint> is required (see ota-runtimes.json)');
  if (!['previous', 'embedded'].includes(options.mode)) fail('--mode must be previous or embedded');
  return options;
}

async function confirm(channel, options) {
  if (options.yes || !channel.startsWith('production')) return;
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`Roll back PRODUCTION channel ${channel} (${options.mode})? Type yes: `);
  prompt.close();
  if (answer.trim() !== 'yes') fail('Cancelled.');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const info = lib.profileInfo(options.profile);
  const env = lib.releaseEnv({ profile: options.profile, provider: options.provider, envFile: options.envFile });
  const provider = env.IRL_UPDATES_PROVIDER;
  await confirm(info.channel, options);

  if (provider === 'self') {
    if (!env.IRL_OTA_PUBLISH_TOKEN) fail('Set IRL_OTA_PUBLISH_TOKEN (the publisher token of the update server).');
    const config = lib.publicConfig(env);
    const args = [path.join(lib.repoRoot, 'scripts', 'ota-self', 'rollback.mjs'), '--api', lib.otaApiOrigin(env, config), '--runtime', options.runtime,
      '--platform', 'android', '--channel', info.channel, '--mode', options.mode];
    if (config.updates?.codeSigningCertificate) args.push('--cert', path.resolve(lib.mobileRoot, config.updates.codeSigningCertificate));
    const result = spawnSync(process.execPath, args, { cwd: lib.repoRoot, env, stdio: 'inherit', windowsHide: true });
    if (result.status !== 0) fail(`rollback failed (exit ${result.status})`);
  } else {
    const message = options.message || `Roll back (${options.mode})`;
    if (options.mode === 'previous' && !options.group) fail('With EAS, pass --group <id of the last good update group> (eas update:list --branch ' + info.channel + ').');
    const args = options.mode === 'previous'
      ? ['update:republish', '--group', options.group, '--destination-branch', info.channel, '--platform', 'android', '--message', message, '--non-interactive']
      : ['update:roll-back-to-embedded', '--branch', info.channel, '--runtime-version', options.runtime, '--platform', 'android', '--message', message, '--non-interactive'];
    const result = lib.easCli(args, env);
    process.stdout.write(result.stdout || '');
    if (result.status !== 0) fail(`eas ${args[0]} failed\n${(result.stderr || '').slice(-3000)}`);
  }

  const check = spawnSync(process.execPath, [path.join(__dirname, 'ota-gate.cjs'), 'readback', options.runtime, '--profile', options.profile,
    ...(options.provider ? ['--provider', options.provider] : []), ...(options.envFile ? ['--env-file', options.envFile] : [])], { stdio: 'inherit' });
  if (check.status !== 0) fail('Rolled back, but the read-back failed: check the server.');
  console.log('ROLLED BACK. Devices pick it up on their second launch (the first downloads, the second runs it).');
}

main().catch((error) => fail(error.message));
