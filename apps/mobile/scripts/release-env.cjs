/**
 * The one place that decides the environment a binary is built with. build-aab-local.cjs and ota-gate.cjs both use it, so an
 * update is exported with exactly the settings the installed binary was built with (a different env means a different
 * fingerprint or different JavaScript, and the update lands nowhere or breaks the app).
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '..', '..');
const runtimesFile = path.join(mobileRoot, 'ota-runtimes.json');

/** Variables that never describe the built app, so they stay out of the environment hash. */
const NOT_PART_OF_BUILD = /^(IRL_SIGNING_|IRL_OTA_|IRL_SHORT_DRIVE|IRL_JAVA_HOME|IRL_RELEASE_BRANCH|IRL_VERIFY_)/;

function loadEas() {
  return JSON.parse(fs.readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8'));
}

function profileInfo(profile) {
  const eas = loadEas();
  const entry = eas.build[profile];
  if (!entry) throw new Error(`Unknown build profile "${profile}". Known: ${Object.keys(eas.build).join(', ')}`);
  return { channel: entry.channel, env: entry.env || {}, buildType: entry.android?.buildType === 'app-bundle' ? 'aab' : 'apk' };
}

/**
 * process.env plus the profile. With an env file, ambient EXPO_PUBLIC_* values are dropped so a shell left over from another
 * build cannot leak into this one.
 */
function releaseEnv({ profile, provider, envFile } = {}) {
  const info = profileInfo(profile);
  let env = { ...process.env };
  if (envFile) {
    const dotenv = require(path.join(mobileRoot, 'node_modules', 'dotenv'));
    env = Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith('EXPO_PUBLIC_')));
    Object.assign(env, dotenv.parse(fs.readFileSync(path.resolve(envFile))));
  }
  Object.assign(env, info.env, {
    IRL_BUILD_PROFILE: profile,
    IRL_UPDATES_CHANNEL: info.channel,
    IRL_UPDATES_PROVIDER: provider || env.IRL_UPDATES_PROVIDER || 'self',
    NODE_ENV: 'production',
    CI: '1',
    EAS_BUILD_PROFILE: profile,
    EAS_BUILD_PLATFORM: 'android',
    EXPO_UPDATES_WORKFLOW_OVERRIDE: 'managed',
    // Only this environment counts: a developer's .env files must never leak into a release binary or update.
    EXPO_NO_DOTENV: '1',
  });
  if (!env.IRL_GOOGLE_SERVICES_JSON && fs.existsSync(path.join(repoRoot, 'google-services.json'))) {
    env.IRL_GOOGLE_SERVICES_JSON = '../../google-services.json';
  }
  return env;
}

/** The names and a hash of every build-affecting variable (values are never written to disk). */
function envFingerprint(env) {
  const names = Object.keys(env)
    .filter((key) => (key.startsWith('EXPO_PUBLIC_') || key.startsWith('IRL_')) && !NOT_PART_OF_BUILD.test(key) && env[key] !== '')
    .sort();
  const hash = crypto.createHash('sha256').update(names.map((n) => `${n}=${env[n]}`).join('\n')).digest('hex');
  return { names, hash };
}

/** Run a package's bin from apps/mobile with node (Windows cannot spawn .cmd shims without a shell). */
function runBin(pkg, args, env, { capture = true, cwd = mobileRoot } = {}) {
  const root = path.join(cwd, 'node_modules', pkg);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin[pkg] ?? Object.values(manifest.bin)[0];
  const result = spawnSync(process.execPath, [path.resolve(root, bin), ...args], {
    cwd, env, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024, stdio: capture ? 'pipe' : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const tail = `${(result.stderr || '').slice(-4000)}\n${(result.stdout || '').slice(-4000)}`;
    throw new Error(`${pkg} ${args[0]} failed (exit ${result.status})\n${tail}`);
  }
  return result.stdout || '';
}

function parseJsonOutput(text) {
  const start = text.indexOf('{');
  if (start < 0) throw new Error(`Expected JSON output, got: ${text.slice(0, 400)}`);
  return JSON.parse(text.slice(start));
}

/** The runtime version a binary built with `env` embeds (the managed fingerprint). */
function resolveRuntime(env, cwd = mobileRoot) {
  const out = runBin('expo-updates', ['runtimeversion:resolve', '--platform', 'android', '--workflow', 'managed'], env, { cwd });
  const runtime = parseJsonOutput(out).runtimeVersion;
  if (!/^[a-f0-9]{40,64}$/.test(runtime || '')) throw new Error(`Unexpected runtime version: ${runtime}`);
  return runtime;
}

/**
 * The evaluated Expo config for `env`. The "prebuild" view, because the "public" one drops the code-signing certificate and key id,
 * which made signed builds look unsigned and skipped the signature check on read-back.
 */
function appConfig(env, cwd = mobileRoot) {
  return parseJsonOutput(runBin('expo', ['config', '--type', 'prebuild', '--json'], env, { cwd }));
}

function readRuntimes() {
  return JSON.parse(fs.readFileSync(runtimesFile, 'utf8'));
}

function recordRuntime(entry) {
  const data = readRuntimes();
  data.runtimes = data.runtimes.filter((r) => !(r.runtime === entry.runtime && r.channel === entry.channel && r.provider === entry.provider));
  data.runtimes.push(entry);
  fs.writeFileSync(runtimesFile, `${JSON.stringify(data, null, 2)}\n`);
}

function git(args) {
  const result = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

/** Uncommitted changes in anything that ends up in the app bundle. */
function dirtyBundleFiles() {
  return git(['status', '--porcelain', '--', 'apps/mobile', 'packages/shared']);
}

/** Where to publish for the self-hosted provider: IRL_OTA_API_URL, else the origin the app asks for updates. */
function otaApiOrigin(env, config) {
  const value = env.IRL_OTA_API_URL || (config.updates?.url || '').replace(/\/v1\/ota\/manifest$/, '');
  if (!value) throw new Error('No update server: set EXPO_PUBLIC_API_URL (or IRL_OTA_API_URL).');
  return value.replace(/\/+$/, '');
}

/** The global EAS CLI entry (npx eas-cli hangs on some machines); EAS_CLI_RUN overrides. */
function easCli(args, env) {
  let entry = env.EAS_CLI_RUN;
  if (!entry) {
    const root = spawnSync('npm', ['root', '-g'], { shell: true, encoding: 'utf8' }).stdout.trim();
    entry = path.join(root, 'eas-cli', 'bin', 'run');
  }
  if (!fs.existsSync(entry)) throw new Error(`eas-cli not found at ${entry}. Install it globally or set EAS_CLI_RUN.`);
  return spawnSync(process.execPath, [entry, ...args], { cwd: mobileRoot, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
}

module.exports = {
  mobileRoot, repoRoot, runtimesFile, loadEas, profileInfo, releaseEnv, envFingerprint, runBin, resolveRuntime, appConfig,
  readRuntimes, recordRuntime, git, parseJsonOutput, dirtyBundleFiles, otaApiOrigin, easCli,
};
