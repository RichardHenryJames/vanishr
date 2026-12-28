import type { Me } from '@irl/shared';

/** What `/api/session/*` returns to the browser. The refresh token is never part of it: it only ever lives in an httpOnly cookie. */
export interface SessionPayload {
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Present on sign-in and when the refresh token was rotated; absent when the current access token was simply handed back. */
  user?: Me;
  isNewUser?: boolean;
}

export const CSRF_HEADER = 'x-irl-csrf';
export const CSRF_VALUE = '1';
