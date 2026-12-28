// Shared command-line helpers. Node 22+, no dependencies.
import { X509Certificate } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DEFAULT_TOKEN_ENV = 'IRL_OTA_PUBLISH_TOKEN';

/** An expected failure; the message is shown without a stack trace. Exit codes: 1 usage, 2 refused by the server, 3 verification failed. */
export class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

export function options(spec, usage) {
  try {
    const { values } = parseArgs({ options: { ...spec, help: { type: 'boolean' } }, strict: true, allowPositionals: false });
    if (values.help) {
      console.log(usage);
      process.exit(0);
    }
    return values;
  } catch (error) {
    throw new CliError(`${error.message}\n\n${usage}`);
  }
}

export function required(values, name) {
  if (!values[name]) throw new CliError(`--${name} is required`);
  return values[name];
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** The API origin. Plain http is accepted only for this machine, so the publisher token never crosses a network unencrypted. */
export function apiBase(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CliError('--api must be a URL such as https://api.example.com');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOOPBACK.has(url.hostname))) {
    throw new CliError('--api must use https (http is allowed for localhost only)');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

export function publisherToken(envName = DEFAULT_TOKEN_ENV) {
  const token = process.env[envName]?.trim();
  if (!token) throw new CliError(`Set the publisher token in the environment variable ${envName}`);
  return token;
}

/** The public code-signing certificate: --cert, else IRL_UPDATES_CERT_PATH, else the usual places. Null when there is none. */
export function findCertificate(explicit, project) {
  const candidates = explicit
    ? [resolve(explicit)]
    : [
        process.env.IRL_UPDATES_CERT_PATH && resolve(project ?? process.cwd(), process.env.IRL_UPDATES_CERT_PATH),
        project && join(project, 'certs', 'irl-ota.crt'),
        join(REPOSITORY_ROOT, 'apps', 'mobile', 'certs', 'irl-ota.crt'),
        join(REPOSITORY_ROOT, '.irl-local', 'ota', 'irl-ota.crt'),
      ].filter(Boolean);
  const path = candidates.find((candidate) => existsSync(candidate));
  if (!path) {
    if (explicit) throw new CliError(`No certificate at ${explicit}`);
    return null;
  }
  return { path, certificate: new X509Certificate(readFileSync(path)) };
}

export async function run(main) {
  try {
    await main();
  } catch (error) {
    if (error instanceof CliError) {
      console.error(`error: ${error.message}`);
      process.exitCode = error.exitCode;
    } else {
      console.error(`error: ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`);
      process.exitCode = 1;
    }
  }
}
