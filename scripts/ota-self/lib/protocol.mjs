// The client half of the Expo Updates protocol v1, as expo-updates (SDK 59) speaks it: request headers, multipart parsing,
// expo-signature verification and asset hash checks.
import { createHash, verify } from 'node:crypto';

export const SIGNATURE_REQUEST = 'sig, keyid="main", alg="rsa-v1_5-sha256"';
export const SIGNATURE_ALGORITHM = 'rsa-v1_5-sha256';
const ACCEPT = 'multipart/mixed,application/expo+json,application/json';

export const sha256Base64Url = (bytes) => createHash('sha256').update(bytes).digest('base64url');

/** SHA-256 of the public key, the value /v1/ota/health reports as publicKeySha256. */
export const publicKeyFingerprint = (publicKey) =>
  createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');

export function requestHeaders({ platform, runtime, channel, currentUpdateId, embeddedUpdateId, failedIds, expectSignature = true, accept = ACCEPT, protocol = '1' }) {
  const headers = {
    Accept: accept,
    'Expo-API-Version': '1',
    'Expo-Updates-Environment': 'BARE',
    'Expo-JSON-Error': 'true',
    'EAS-Client-ID': '00000000-0000-4000-8000-000000000001',
  };
  if (platform) headers['Expo-Platform'] = platform;
  if (protocol) headers['Expo-Protocol-Version'] = protocol;
  if (runtime) headers['Expo-Runtime-Version'] = runtime;
  if (channel) headers['expo-channel-name'] = channel;
  if (currentUpdateId) headers['Expo-Current-Update-ID'] = currentUpdateId;
  if (embeddedUpdateId) headers['Expo-Embedded-Update-ID'] = embeddedUpdateId;
  if (failedIds?.length) headers['Expo-Recent-Failed-Update-IDs'] = failedIds.map((id) => `"${id}"`).join(', ');
  if (expectSignature) headers['expo-expect-signature'] = SIGNATURE_REQUEST;
  return headers;
}

/** RFC 2046 splitting that keeps every part body byte for byte (signatures cover exactly these bytes). */
export function parseMultipart(body, boundary) {
  const delimiter = Buffer.from(`\r\n--${boundary}`);
  const data = Buffer.concat([Buffer.from('\r\n'), body]);
  const parts = [];
  let position = data.indexOf(delimiter);
  if (position < 0) throw new Error('multipart body has no boundary');
  for (;;) {
    let cursor = position + delimiter.length;
    if (data.subarray(cursor, cursor + 2).toString() === '--') return parts;
    const headerEnd = data.indexOf('\r\n\r\n', cursor);
    if (headerEnd < 0) throw new Error('multipart part has no header block');
    cursor = data.indexOf('\r\n', cursor) + 2;
    const headers = {};
    for (const line of data.subarray(cursor, headerEnd).toString('utf8').split('\r\n')) {
      const colon = line.indexOf(':');
      if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
    const next = data.indexOf(delimiter, headerEnd + 4);
    if (next < 0) throw new Error('multipart body is not terminated');
    const name = /name="([^"]*)"/.exec(headers['content-disposition'] ?? '')?.[1];
    parts.push({ name, headers, body: data.subarray(headerEnd + 4, next) });
    position = next;
  }
}

/** An SFV dictionary of strings: sig="...", keyid="main", alg="rsa-v1_5-sha256". */
export function parseSignature(header) {
  return Object.fromEntries([...String(header ?? '').matchAll(/([a-z]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
}

/** Throws unless the part carries a signature that the certificate embedded in the app accepts. */
export function verifySignature(part, certificate, keyId = 'main') {
  const signature = parseSignature(part.headers['expo-signature']);
  if (!signature.sig) throw new Error(`the ${part.name} part is not signed`);
  if (signature.keyid !== keyId) throw new Error(`the ${part.name} part is signed with key id "${signature.keyid}", expected "${keyId}"`);
  if (signature.alg !== SIGNATURE_ALGORITHM) throw new Error(`unexpected signature algorithm "${signature.alg}"`);
  if (!verify('RSA-SHA256', part.body, certificate.publicKey, Buffer.from(signature.sig, 'base64'))) {
    throw new Error(`the signature of the ${part.name} part does not match the certificate`);
  }
}

/** GET /v1/ota/manifest with the given client state. `manifest` or `directive` holds the parsed part. */
export async function fetchManifest(base, client) {
  const response = await fetch(`${base}/v1/ota/manifest`, { headers: requestHeaders(client) });
  const body = Buffer.from(await response.arrayBuffer());
  const type = response.headers.get('content-type') ?? '';
  let parts = [];
  if (type.startsWith('multipart/mixed')) {
    const boundary = /boundary="?([^";\s]+)"?/.exec(type)?.[1];
    parts = parseMultipart(body, boundary);
  } else if (response.ok && type.includes('json')) {
    parts = [{ name: 'manifest', headers: { 'expo-signature': response.headers.get('expo-signature') ?? undefined }, body }];
  }
  const json = (name) => {
    const part = parts.find((candidate) => candidate.name === name);
    return part ? JSON.parse(part.body.toString('utf8')) : undefined;
  };
  return { status: response.status, headers: response.headers, parts, body, manifest: json('manifest'), directive: json('directive') };
}

/** Downloads one manifest asset and checks its hash, as the client does before it accepts an update. */
export async function downloadAsset(asset, platform = 'android') {
  const response = await fetch(asset.url, { headers: { Accept: '*/*', 'Expo-Platform': platform, 'Expo-Protocol-Version': '1' } });
  if (response.status !== 200) throw new Error(`asset ${asset.key} answered ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256Base64Url(bytes) !== asset.hash) throw new Error(`asset ${asset.key} does not match its hash`);
  return { response, bytes };
}
