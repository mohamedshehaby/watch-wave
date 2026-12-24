/**
 * What the browser remembers about the session, so that a page view does not have to ask the server.
 * Hints only: the server decides who is signed in on every request. A missing hint costs one
 * `getCurrentUser()` call; a wrong "signed out" one hides the avatar menu and every library control in that
 * browser until it expires (the pages themselves still work, and signing in again deletes it).
 *
 * `ww_signed_out=1` (a cookie JavaScript can read; the session cookie is HttpOnly) is written when the
 * server has just answered "signed out". While it is there `useCurrentUser` answers signed out without a
 * request. No cookie means unknown, so the server is asked: a session that predates this code is never
 * mistaken for signed out. Every `/api/auth/*` response deletes it (`clearSignedOutHint`, in the route), so
 * any sign-in, whichever page or provider it goes through, is followed by a real lookup.
 * A lookup that started signed out can answer after a sign-in and write the hint again: the sign-in forms
 * delete it once more just before their full page load (LoginForm, CreateAccountForm), when no lookup is left.
 * ponytail: the same late answer in ANOTHER tab is not covered, and that browser looks signed out for up to
 * SIGNED_OUT_MAX_AGE (signing in again clears it). If that ever matters, have the route write a "signed in"
 * cookie instead and compare.
 */
export const SIGNED_OUT_COOKIE = "ww_signed_out";
export const SIGNED_OUT_MAX_AGE = 60 * 60; // seconds

export const hasSignedOutHint = (cookies: string) => cookies.split("; ").includes(`${SIGNED_OUT_COOKIE}=1`);
export const signedOutHint = () => `${SIGNED_OUT_COOKIE}=1; Path=/; Max-Age=${SIGNED_OUT_MAX_AGE}; SameSite=Lax`;
/** A `Set-Cookie` (or `document.cookie`) value that deletes the hint. */
export const clearSignedOutHint = () => `${SIGNED_OUT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;

/**
 * next-auth re-issues the session cookie (30 more days) only when `/api/auth/session` is fetched, which
 * its `SessionProvider` did on every page view and tab focus. The provider is gone, so a signed-in browser
 * fetches it at most once per SESSION_REFRESH_MS instead (checked on each page load and each return to the
 * tab); without this an active user would be signed out 30 days after signing in.
 */
export const SESSION_REFRESHED_KEY = "ww:session-refreshed";
export const SESSION_REFRESH_MS = 24 * 60 * 60 * 1000;
/** `last` is what localStorage holds: null, a timestamp (in the future if the clock was once ahead: due), or anything else. */
export const sessionRefreshDue = (last: string | null, now: number) => !(Math.abs(now - Number(last)) < SESSION_REFRESH_MS);
