const KEY = 'irl_ref';
const VALID = /^[A-Za-z0-9_-]{3,40}$/;

export function isValidReferral(code: string | null | undefined): code is string {
  return typeof code === 'string' && VALID.test(code);
}

/** Remembers `?ref=` for this tab so the code survives the walk from a share link to the sign-in form. */
export function captureReferral(search: string): string | null {
  const code = new URLSearchParams(search).get('ref');
  if (!isValidReferral(code)) return null;
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    // Private mode: the prop on the sign-in page still carries it.
  }
  return code;
}

export function getReferral(): string | null {
  try {
    const code = sessionStorage.getItem(KEY);
    return isValidReferral(code) ? code : null;
  } catch {
    return null;
  }
}
