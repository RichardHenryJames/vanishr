// Run with: node --test scripts/ota-self/
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, X509Certificate } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createSelfSignedCertificate } from './lib/certificate.mjs';
import { apiBase, REPOSITORY_ROOT } from './lib/cli.mjs';
import { readExport } from './lib/export.mjs';
import { parseMultipart, verifySignature } from './lib/protocol.mjs';
import { createTar } from './lib/tar.mjs';

mkdirSync(join(REPOSITORY_ROOT, '.irl-local'), { recursive: true });
const scratch = mkdtempSync(join(REPOSITORY_ROOT, '.irl-local', 'ota-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const certificate = new X509Certificate(
  createSelfSignedCertificate({ ...keys, commonName: 'test', notBefore: new Date(Date.now() - 1000), notAfter: new Date('2055-01-01T00:00:00Z') }),
);

test('the certificate is a self-signed code-signing certificate, also beyond 2049', () => {
  assert.ok(certificate.verify(keys.publicKey));
  assert.ok(certificate.checkPrivateKey(keys.privateKey));
  assert.equal(certificate.issuer, certificate.subject);
  assert.deepEqual(certificate.keyUsage, ['1.3.6.1.5.5.7.3.3']); // Node reports the extended key usage here
  assert.equal(new Date(certificate.validTo).getUTCFullYear(), 2055);
});

test('multipart parts keep their exact bytes and their signature is checked', () => {
  const body = Buffer.from('{"note":"--b\\r\\n --bo not the boundary"}\r\n--bo');
  const signature = sign('RSA-SHA256', body, keys.privateKey).toString('base64');
  const wire = Buffer.concat([
    Buffer.from(`--bound\r\ncontent-disposition: form-data; name="manifest"\r\nexpo-signature: sig="${signature}", keyid="main", alg="rsa-v1_5-sha256"\r\n\r\n`),
    body,
    Buffer.from('\r\n--bound--\r\n'),
  ]);
  const [part, ...others] = parseMultipart(wire, 'bound');
  assert.equal(others.length, 0);
  assert.equal(part.name, 'manifest');
  assert.deepEqual(part.body, body);
  verifySignature(part, certificate);
  assert.throws(() => verifySignature({ ...part, body: Buffer.from('tampered') }, certificate), /does not match/);
  assert.throws(() => verifySignature({ ...part, headers: {} }, certificate), /not signed/);
});

test('a Windows export is read with forward slashes, only for the chosen platform, and cannot escape its directory', () => {
  const directory = join(scratch, 'export');
  mkdirSync(join(directory, 'assets'), { recursive: true });
  writeFileSync(join(directory, 'bundle.hbc'), 'bundle');
  writeFileSync(join(directory, 'assets', 'abc'), 'asset');
  const metadata = (bundle) => ({ version: 0, fileMetadata: { android: { bundle, assets: [{ path: 'assets\\abc', ext: 'png' }] }, ios: { bundle: 'none', assets: [] } } });
  writeFileSync(join(directory, 'metadata.json'), JSON.stringify(metadata('bundle.hbc')));
  const { upload, fileCount } = readExport(directory, 'android', { name: 'x' });
  assert.equal(fileCount, 2);
  assert.deepEqual([...upload.keys()], ['metadata.json', 'ota-hashes.json', 'expoConfig.json', 'bundle.hbc', 'assets/abc']);
  assert.ok(!upload.get('metadata.json').toString().includes('\\\\'));
  assert.ok(!('ios' in JSON.parse(upload.get('metadata.json')).fileMetadata));
  writeFileSync(join(directory, 'metadata.json'), JSON.stringify(metadata('../outside')));
  assert.throws(() => readExport(directory, 'android'), /outside the export/);
});

test('tar entries with names over 100 bytes carry a PAX path record', () => {
  const name = `assets/${'a'.repeat(150)}`;
  const tar = createTar([[name, Buffer.from('x')]]);
  assert.equal(String.fromCharCode(tar[156]), 'x');
  assert.equal(tar.subarray(512, 512 + 200).toString().split('\n')[0], `${name.length + 10} path=${name}`);
});

test('the publisher token is never sent over plain http except to this machine', () => {
  assert.equal(apiBase('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(apiBase('https://api.example.com'), 'https://api.example.com');
  assert.throws(() => apiBase('http://api.example.com'), /https/);
});
