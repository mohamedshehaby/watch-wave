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
 * A lookup that started signed out can answer after a sign-in, and would write the hint again. So the sign-in
 * forms (LoginForm, CreateAccountForm, SecuritySection) call `noteSignIn()` just before their full page load:
 * it deletes the hint once more, when no lookup of that tab is left, and notes the time in localStorage, which
 * every tab reads. A "signed out" answer to a question asked before that time (a lookup still on its way in
 * ANOTHER tab) never becomes the hint: `useCurrentUser` asks once more instead.
 * ponytail: not covered are a browser whose storage throws, a sign-in that goes through none of those forms (a
 * Google button, if one is ever shown) and an answer that lands in the instant before the note reaches the other
 * tab's process; there that browser looks signed out for up to SIGNED_OUT_MAX_AGE (signing in again clears it).
 * If that ever matters, have the route set the time in a cookie, in the response that sets the session.
 */
export const SIGNED_OUT_COOKIE = "ww_signed_out";
export const SIGNED_OUT_MAX_AGE = 60 * 60; // seconds

export const hasSignedOutHint = (cookies: string) => cookies.split("; ").includes(`${SIGNED_OUT_COOKIE}=1`);
export const signedOutHint = () => `${SIGNED_OUT_COOKIE}=1; Path=/; Max-Age=${SIGNED_OUT_MAX_AGE}; SameSite=Lax`;
/** A `Set-Cookie` (or `document.cookie`) value that deletes the hint. */
export const clearSignedOutHint = () => `${SIGNED_OUT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;

export const SIGNED_IN_AT_KEY = "ww:signed-in-at";

/**
 * For a sign-in form, in the browser: once its sign-in has answered, just before the full page load. A note
 * with no session behind it (the sign-in failed) only costs a late lookup one more question.
 */
export function noteSignIn() {
  try {
    localStorage.setItem(SIGNED_IN_AT_KEY, String(Date.now()));
  } catch {}
  document.cookie = clearSignedOutHint();
}

/**
 * Whether this browser noted a sign-in between `asked` and now, which makes a "signed out" answer to a question
 * asked at `asked` out of date. A time in the future (the clock was once ahead) is no sign-in: it would make
 * every such answer suspect until the clock caught up.
 */
export function signedInSince(asked: number) {
  let at = NaN;
  try {
    at = Number(localStorage.getItem(SIGNED_IN_AT_KEY));
  } catch {}
  return asked <= at && at <= Date.now();
}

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
