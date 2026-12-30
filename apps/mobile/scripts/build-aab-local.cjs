#!/usr/bin/env node
/**
 * Local Gradle release build (no EAS account, queue or quota), adapted from the RefOpen release tooling.
 *
 *   node scripts/build-aab-local.cjs --profile production-play|production-apk|preview [--provider self|eas]
 *        [--env-file <file>] [--arch x86_64] [--out <dir>] [--workers 4] [--keep-android] [--no-export-check]
 *        [--no-record] [--no-verify]
 *
 * Steps: check config -> managed fingerprint -> Metro export (syntax gate) -> expo prebuild -> Gradle -> record the runtime in
 * ota-runtimes.json -> verify the artifact. Store profiles require a clean git tree. Signing comes only from
 * IRL_SIGNING_KEYSTORE / IRL_SIGNING_PASSWORD / IRL_SIGNING_ALIAS; without them the build is signed with the debug key and is
 * for testing only. On Windows, build from a short real path (e.g. a git worktree at C:\irl) to stay under the path limit;
 * a subst drive breaks React Native codegen.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const lib = require('./release-env.cjs');

const fail = (message) => {
  console.error(`ERROR: ${message}`);
  process.exit(1);
};

function parseArgs(argv) {
  const parsed = { workers: 4, exportCheck: true, record: true, verify: true, keepAndroid: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined) fail(`${arg} needs a value`);
      return next;
    };
    if (arg === '--profile') parsed.profile = value();
    else if (arg === '--provider') parsed.provider = value();
    else if (arg === '--env-file') parsed.envFile = value();
    else if (arg === '--arch') parsed.arch = value();
    else if (arg === '--out') parsed.out = value();
    else if (arg === '--workers') parsed.workers = Number(value());
    else if (arg === '--format') parsed.format = value();
    else if (arg === '--keep-android') parsed.keepAndroid = true;
    else if (arg === '--no-export-check') parsed.exportCheck = false;
    else if (arg === '--no-record') parsed.record = false;
    else if (arg === '--no-verify') parsed.verify = false;
    else fail(`Unknown argument ${arg}`);
  }
  if (!parsed.profile) fail('--profile <production-play|production-apk|preview> is required');
  return parsed;
}

/** `subst` mappings look like "I:\: => C:\path". Returns the short-drive equivalent of `dir`, if one exists. */
function shortPath(dir) {
  if (process.platform !== 'win32') return dir;
  const out = spawnSync('cmd.exe', ['/d', '/c', 'subst'], { encoding: 'utf8' }).stdout || '';
  for (const line of out.split(/\r?\n/)) {
    const match = /^([A-Z]:)\\: => (.+)$/i.exec(line.trim());
    if (!match) continue;
    const target = path.resolve(match[2]);
    if (dir.toLowerCase() === target.toLowerCase() || dir.toLowerCase().startsWith(`${target.toLowerCase()}\\`)) {
      return `${match[1]}\\${path.relative(target, dir)}`;
    }
  }
  return dir;
}

function resolveJdk17(env) {
  const candidates = [env.IRL_JAVA_HOME];
  for (const root of ['C:\\Program Files\\Microsoft', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java', path.join(os.homedir(), '.jdks'), '/usr/lib/jvm']) {
    if (!fs.existsSync(root)) continue;
    for (const name of fs.readdirSync(root).sort().reverse()) if (name.includes('17')) candidates.push(path.join(root, name));
  }
  for (const home of candidates.filter(Boolean)) {
    const release = path.join(home, 'release');
    if (fs.existsSync(release) && /JAVA_VERSION="17[."]/.test(fs.readFileSync(release, 'utf8'))) return home;
  }
  return fail('JDK 17 not found. Install one or set IRL_JAVA_HOME to it.');
}

const args = parseArgs(process.argv.slice(2));
const info = lib.profileInfo(args.profile);
const format = args.format || info.buildType;
const isStore = args.profile.startsWith('production');
const root = shortPath(lib.mobileRoot);
const env = lib.releaseEnv({ profile: args.profile, provider: args.provider, envFile: args.envFile });
const provider = env.IRL_UPDATES_PROVIDER;
const jdk = resolveJdk17(env);
env.JAVA_HOME = jdk;
env.ANDROID_HOME = env.ANDROID_HOME || path.join(env.LOCALAPPDATA || '', 'Android', 'Sdk');
const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') || 'PATH';
env[pathKey] = `${path.join(jdk, 'bin')}${path.delimiter}${env[pathKey] || ''}`;

const androidDir = path.join(root, 'android');
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
const out = path.resolve(args.out || path.join(lib.mobileRoot, '.irl-local', 'builds', `${args.profile}-${provider}-${stamp}`));
const logs = path.join(out, 'logs');
fs.mkdirSync(logs, { recursive: true });
const step = (n, text) => console.log(`\n[${n}/7] ${text}  (${new Date().toLocaleTimeString()})`);
const bin = (label, pkg, binArgs) => {
  const output = lib.runBin(pkg, binArgs, env, { cwd: root });
  fs.writeFileSync(path.join(logs, `${label}.log`), output);
  return output;
};

// 1 checks ---------------------------------------------------------------------------------------------------------
step(1, 'checks');
const commit = lib.git(['rev-parse', 'HEAD']);
const dirty = lib.git(['status', '--porcelain', '--', 'apps/mobile', 'packages/shared']) !== '';
if (isStore && dirty) fail('Store builds need a clean apps/mobile and packages/shared tree (commit first).');
const config = lib.appConfig(env, root);
assert.equal(config.android.package, 'app.vanishr.android', 'package');
assert.equal(config.runtimeVersion.policy, 'fingerprint', 'runtimeVersion.policy');
assert.ok(config.updates.url, 'updates.url is empty: set EXPO_PUBLIC_API_URL (self) or use --provider eas');
assert.equal(config.updates.requestHeaders['expo-channel-name'], info.channel, 'channel header');
if (provider === 'self' && !config.updates.codeSigningCertificate) {
  if (isStore) fail('Self-hosted updates must be code signed in a store build.');
  console.warn('WARNING: no code-signing certificate: this test build accepts unsigned updates.');
}
console.log(`profile ${args.profile}, provider ${provider}, channel ${info.channel}, ${format}${args.arch ? ` (${args.arch})` : ''}, JDK ${jdk}`);
console.log(`project ${root}; commit ${commit.slice(0, 8)}${dirty ? ' (dirty)' : ''}`);

// 2 fingerprint ----------------------------------------------------------------------------------------------------
step(2, 'managed runtime fingerprint');
const runtime = lib.resolveRuntime(env, root);
console.log(`runtime ${runtime}`);

// 3 export ---------------------------------------------------------------------------------------------------------
if (args.exportCheck) {
  step(3, 'Metro export (syntax gate)');
  const exportDir = path.join(out, 'export');
  bin('export', 'expo', ['export', '--platform', 'android', '--output-dir', exportDir]);
  fs.rmSync(exportDir, { recursive: true, force: true });
} else step(3, 'Metro export skipped');

// 4 prebuild -------------------------------------------------------------------------------------------------------
step(4, `expo prebuild${args.keepAndroid ? ' (keeping android/)' : ' --clean'}`);
bin('prebuild', 'expo', ['prebuild', '--platform', 'android', '--no-install', ...(args.keepAndroid ? [] : ['--clean'])]);
assert.ok(fs.existsSync(path.join(androidDir, 'app', 'build.gradle')), 'prebuild did not generate android/');
assert.equal(lib.resolveRuntime(env, root), runtime, 'the fingerprint changed during prebuild');
if (process.platform === 'win32') {
  // CMake allows 1000-character object paths when targeting Android, past what Windows and ninja can open.
  const gradle = path.join(androidDir, 'app', 'build.gradle');
  if (!fs.readFileSync(gradle, 'utf8').includes('CMAKE_OBJECT_PATH_MAX'))
    fs.appendFileSync(gradle, '\nandroid { defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=250" } } } }\n');
}

// 5 gradle ---------------------------------------------------------------------------------------------------------
const task = format === 'aab' ? ':app:bundleRelease' : ':app:assembleRelease';
step(5, `gradle ${task}`);
const gradleLog = path.join(logs, 'gradle.log');
console.log(`log: ${gradleLog}`);
const fd = fs.openSync(gradleLog, 'w');
const gradleArgs = [task, `--max-workers=${args.workers}`, '--console=plain', '--no-daemon', ...(args.arch ? [`-PreactNativeArchitectures=${args.arch}`] : [])];
const started = Date.now();
const gradle = process.platform === 'win32'
  ? spawnSync(env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `gradlew.bat ${gradleArgs.join(' ')}`], { cwd: androidDir, env, stdio: ['ignore', fd, fd], windowsHide: true })
  : spawnSync('./gradlew', gradleArgs, { cwd: androidDir, env, stdio: ['ignore', fd, fd] });
fs.closeSync(fd);
const minutes = Number(((Date.now() - started) / 60000).toFixed(1));
if (gradle.status !== 0) {
  console.error(fs.readFileSync(gradleLog, 'utf8').split(/\r?\n/).slice(-80).join('\n'));
  fail(`gradle failed after ${minutes} min; see ${gradleLog}`);
}
console.log(`gradle finished in ${minutes} min`);

// 6 record ---------------------------------------------------------------------------------------------------------
step(6, 'record');
const built = format === 'aab'
  ? path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
  : path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
assert.ok(fs.existsSync(built), `missing ${built}`);
const file = path.join(out, `irl-around-${config.version}-${config.android.versionCode}-${args.profile}.${format}`);
fs.copyFileSync(built, file);
const environment = lib.envFingerprint(env);
const certificate = config.updates.codeSigningCertificate;
const record = {
  runtime, channel: info.channel, provider, profile: args.profile, version: config.version, versionCode: config.android.versionCode,
  updateUrl: config.updates.url, envNames: environment.names, envHash: environment.hash, commit, dirty, builtAt: new Date().toISOString(),
};
const buildOnly = {
  file, format, arch: args.arch || 'all', signed: env.IRL_SIGNING_KEYSTORE ? 'release' : 'debug',
  webHost: config.extra?.webHost ?? null,
  otaCertificateSha256: certificate ? new crypto.X509Certificate(fs.readFileSync(path.resolve(root, certificate))).fingerprint256.replace(/:/g, '') : null,
  sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), sizeBytes: fs.statSync(file).size, minutes,
};
fs.writeFileSync(path.join(out, 'build.json'), `${JSON.stringify({ ...record, ...buildOnly }, null, 2)}\n`);
if (args.record && args.profile !== 'development') lib.recordRuntime(record);
console.log(`${file} (${(fs.statSync(file).size / 1048576).toFixed(1)} MB)`);

// 7 verify ---------------------------------------------------------------------------------------------------------
if (args.verify) {
  step(7, 'verify the artifact');
  const shell = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  // Windows PowerShell started from PowerShell 7 inherits its PSModulePath and cannot find built-ins like Get-FileHash.
  const verifyEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => shell !== 'powershell.exe' || key.toLowerCase() !== 'psmodulepath'));
  const verify = spawnSync(shell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(lib.mobileRoot, 'scripts', 'verify-aab.ps1'), '-BuildJson', path.join(out, 'build.json')], { stdio: 'inherit', env: verifyEnv });
  if (verify.status !== 0) fail('verification failed: do not ship this artifact');
} else step(7, 'verification skipped');
console.log(`\nDone. Output: ${out}`);
