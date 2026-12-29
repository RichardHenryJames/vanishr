// Calls to the publisher endpoints. The token is only ever sent in the Authorization header and never printed.
import { CliError } from './cli.mjs';

export async function call(base, path, { token, method = 'GET', body, contentType } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (contentType) headers['Content-Type'] = contentType;
  let response;
  try {
    response = await fetch(`${base}${path}`, { method, headers, body });
  } catch (error) {
    const hint = body?.length > 1_000_000 ? ' The server closes the connection when it refuses a large upload; check the token and size limits.' : '';
    throw new CliError(`Cannot reach ${base}${path.split('?')[0]} (${error.cause?.code ?? error.message}).${hint}`, 2);
  }
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, headers: response.headers, json };
}

export async function expectOk(base, path, options) {
  const result = await call(base, path, options);
  if (result.ok && result.json) return result.json;
  const error = result.json?.error;
  const retry = result.headers.get('retry-after');
  throw new CliError(
    `The server answered ${result.status}${error ? ` ${error.code}: ${error.message}` : ''}${retry ? ` (retry after ${retry} s)` : ''}`,
    2,
  );
}

export function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
}
