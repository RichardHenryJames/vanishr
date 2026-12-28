// Reads an `expo export` directory into the files of one publish upload.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { CliError } from './cli.mjs';
import { sha256Base64Url } from './protocol.mjs';

/** `expo export` writes backslashes into metadata.json on Windows. */
export const portablePath = (path) => String(path).replaceAll('\\', '/').replace(/^(\.\/)+/, '');

function readInside(root, name) {
  const file = resolve(root, name);
  if (!file.startsWith(root + sep)) throw new CliError(`metadata.json points outside the export: ${name}`);
  if (!existsSync(file) || !statSync(file).isFile()) throw new CliError(`metadata.json lists a missing file: ${name}`);
  return readFileSync(file);
}

/**
 * The upload: metadata.json (forward slashes, only the chosen platforms), the files it references, ota-hashes.json so the server
 * can check every byte arrived intact, and expoConfig.json when given.
 */
export function readExport(directory, platform, expoConfig) {
  const root = resolve(directory);
  const metadataPath = join(root, 'metadata.json');
  if (!existsSync(metadataPath)) throw new CliError(`${directory} is not an expo export: there is no metadata.json`);
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  const platforms = platform === 'all' ? ['android', 'ios'] : [platform];
  const files = new Map();
  const hashes = {};
  const fileMetadata = {};
  const add = (path) => {
    const name = portablePath(path);
    if (!files.has(name)) {
      const data = readInside(root, name);
      files.set(name, data);
      hashes[name] = sha256Base64Url(data);
    }
    return name;
  };
  for (const target of platforms) {
    const entry = metadata.fileMetadata?.[target];
    if (!entry?.bundle) throw new CliError(`The export has no ${target} bundle (run expo export --platform ${target})`);
    fileMetadata[target] = {
      bundle: add(entry.bundle),
      assets: (entry.assets ?? []).map((asset) => ({ path: add(asset.path), ext: asset.ext })),
    };
  }
  const upload = new Map([['metadata.json', Buffer.from(JSON.stringify({ ...metadata, fileMetadata }))]]);
  upload.set('ota-hashes.json', Buffer.from(JSON.stringify({ files: hashes })));
  if (expoConfig) upload.set('expoConfig.json', Buffer.from(JSON.stringify(expoConfig)));
  for (const [name, data] of files) upload.set(name, data);
  const size = [...files.values()].reduce((total, data) => total + data.length, 0);
  return { upload, platforms, fileCount: files.size, size };
}

function findExpoCli(project) {
  for (let current = project; ; current = dirname(current)) {
    const cli = join(current, 'node_modules', 'expo', 'bin', 'cli');
    if (existsSync(cli)) return cli;
    if (dirname(current) === current) return null;
  }
}

/**
 * The public app config that becomes manifest.extra.expoClient. After an over-the-air update the app reads Constants.expoConfig
 * from there, so it must be evaluated with the same environment variables as the export.
 */
export function loadExpoConfig({ directory, project, file }) {
  const given = file ?? (existsSync(join(directory, 'expoConfig.json')) ? join(directory, 'expoConfig.json') : null);
  if (given) return JSON.parse(readFileSync(given, 'utf8'));
  if (!project) {
    throw new CliError('Pass --project <expo app directory> or --expo-config <file>: the app reads Constants.expoConfig from the update manifest');
  }
  const cli = findExpoCli(resolve(project));
  if (!cli) throw new CliError(`Expo is not installed in ${project}`);
  const result = spawnSync(process.execPath, [cli, 'config', '--type', 'public', '--json'], {
    cwd: resolve(project),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) throw new CliError(`expo config failed:\n${(result.stderr || result.stdout || '').trim().slice(-2000)}`);
  const start = result.stdout.indexOf('{');
  return JSON.parse(result.stdout.slice(start));
}

export function gitCommit(directory) {
  const result = spawnSync('git', ['-C', directory, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : undefined;
}
