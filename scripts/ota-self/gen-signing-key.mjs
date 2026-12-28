#!/usr/bin/env node
// Creates the OTA code-signing key pair and certificate (and optionally a publisher token) outside of git.
import { createHash, generateKeyPairSync, randomBytes, X509Certificate } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createSelfSignedCertificate } from './lib/certificate.mjs';
import { CliError, options, REPOSITORY_ROOT, run } from './lib/cli.mjs';
import { publicKeyFingerprint } from './lib/protocol.mjs';

const USAGE = `Usage: node scripts/ota-self/gen-signing-key.mjs [--out <dir>] [--years 10] [--common-name <text>] [--with-token] [--force]
  --out         where to write the files (default <repo>/.irl-local/ota, which git ignores)
  --with-token  also write a random publisher token and its SHA-256
  --force       replace an existing key (installed apps stop accepting updates until a new store build)`;

/** Secrets written inside the repository must be ignored by git. */
function assertNotCommittable(file) {
  const inside = relative(REPOSITORY_ROOT, file);
  if (inside.startsWith('..') || isAbsolute(inside)) return;
  const result = spawnSync('git', ['-C', REPOSITORY_ROOT, 'check-ignore', '-q', '--no-index', inside]);
  if (result.status === 1) throw new CliError(`${inside} is not ignored by git; choose --out under .irl-local/, .secrets/ or outside the repository`);
}

await run(async () => {
  const args = options(
    { out: { type: 'string' }, years: { type: 'string' }, 'common-name': { type: 'string' }, 'with-token': { type: 'boolean' }, force: { type: 'boolean' } },
    USAGE,
  );
  const out = resolve(args.out ?? join(REPOSITORY_ROOT, '.irl-local', 'ota'));
  const years = Number(args.years ?? 10);
  if (!Number.isInteger(years) || years < 1 || years > 30) throw new CliError('--years must be a number from 1 to 30');

  const keyFile = join(out, 'private-key.pem');
  const certificateFile = join(out, 'irl-ota.crt');
  const tokenFile = join(out, 'publish-token.txt');
  const tokenHashFile = join(out, 'publish-token.sha256');
  assertNotCommittable(keyFile);
  if (args['with-token']) assertNotCommittable(tokenFile);
  if (!args.force && (existsSync(keyFile) || existsSync(certificateFile))) {
    throw new CliError(`A signing key already exists in ${out}. Keep it: apps built with its certificate only accept updates signed by it (--force replaces it).`);
  }

  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000); // tolerate a device clock that is a little behind
  const notAfter = new Date(notBefore);
  notAfter.setUTCFullYear(notAfter.getUTCFullYear() + years);
  const certificate = createSelfSignedCertificate({
    publicKey,
    privateKey,
    commonName: args['common-name'] ?? 'IRL Around OTA',
    notBefore,
    notAfter,
  });
  const parsed = new X509Certificate(certificate);
  if (!parsed.verify(publicKey) || !parsed.checkPrivateKey(privateKey)) throw new CliError('The generated certificate failed its self-check');

  mkdirSync(out, { recursive: true, mode: 0o700 });
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writeFileSync(certificateFile, certificate, { mode: 0o644 });
  if (args['with-token'] && (args.force || !existsSync(tokenFile))) {
    const token = randomBytes(32).toString('base64url');
    writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
    writeFileSync(tokenHashFile, `${createHash('sha256').update(token).digest('hex')}\n`, { mode: 0o600 });
  }

  console.log(`Certificate (public, valid until ${notAfter.toISOString().slice(0, 10)}): ${certificateFile}`);
  console.log(`Public key SHA-256 (compare with /v1/ota/health): ${publicKeyFingerprint(publicKey)}`);
  console.log(`
Bake it into the app before building:
  copy the certificate to apps/mobile/certs/irl-ota.crt (or point IRL_UPDATES_CERT_PATH at it, relative to apps/mobile);
  app.config.ts then sets updates.codeSigningCertificate with codeSigningMetadata { keyid: "main", alg: "rsa-v1_5-sha256" }.
Server: IRL_OTA_SIGNING_KEY_PATH=${keyFile}`);
  if (args['with-token']) console.log(`Server: IRL_OTA_PUBLISH_TOKEN_SHA256=<contents of ${tokenHashFile}>\nPublisher: IRL_OTA_PUBLISH_TOKEN=<contents of ${tokenFile}>`);
  console.log('Back up the private key somewhere safe and offline. Never commit it.');
});
