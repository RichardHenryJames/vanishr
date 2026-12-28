/** Same-origin relative path only. Blocks absolute URLs, protocol-relative URLs and backslash tricks (open redirect). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

export function signInHref(next?: string | null, reason?: string): string {
  const params = new URLSearchParams();
  const safe = safeNext(next, '');
  if (safe) params.set('next', safe);
  if (reason) params.set('reason', reason);
  const qs = params.toString();
  return qs ? `/sign-in?${qs}` : '/sign-in';
}
