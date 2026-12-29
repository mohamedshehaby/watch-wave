import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { SESSION_REFRESHED_KEY, hasSignedOutHint, sessionRefreshDue, signedInSince, signedOutHint } from "@/lib/authHint";

// What the last lookup answered, for the tab-return check below, and this page load's own record of a refresh
// that storage did not keep (blocked, an old private mode, a full quota, where the old record can stay
// readable): there it is once per page load, not once per return to the tab. Zero while storage keeps it.
let signedIn = false;
let unstoredRefreshAt = 0;
let watching = false;

/** Keeps the 30-day session rolling (see authHint.ts). Fire and forget; a failed fetch waits for the next day's, harmless against 30 days. */
function keepSessionAlive() {
  const now = Date.now();
  let last: string | null = null;
  try {
    last = localStorage.getItem(SESSION_REFRESHED_KEY);
  } catch {}
  if (!sessionRefreshDue(last, now) || !sessionRefreshDue(String(unstoredRefreshAt), now)) return;
  try {
    localStorage.setItem(SESSION_REFRESHED_KEY, String(now));
  } catch {
    unstoredRefreshAt = now;
  }
  void fetch("/api/auth/session").catch(() => {});
}

/** A tab that is never reloaded (client navigation only, an installed app) still gets its daily refresh. */
function watchTabReturn() {
  if (watching) return;
  watching = true;
  document.addEventListener("visibilitychange", () => {
    if (signedIn && document.visibilityState === "visible") keepSessionAlive();
  });
}

/**
 * The page view's one auth request, and none at all for a browser the server has just called signed out.
 * A second one only when a sign-in in another tab outdated a "signed out" answer.
 */
async function readCurrentUser() {
  if (hasSignedOutHint(document.cookie)) return (signedIn = false), null;
  const asked = Date.now();
  let user = await getCurrentUser();
  // "Signed out", but this browser signed in (in another tab) after the question was asked: the answer is out
  // of date, and as the hint it would hide the session for an hour. Ask once more; that answer is taken as it is.
  if (!user && signedInSince(asked)) user = await getCurrentUser();
  signedIn = Boolean(user);
  if (user) {
    keepSessionAlive();
    watchTabReturn();
  } else document.cookie = signedOutHint();
  return user;
}

export function useCurrentUser() {
  const isHydrated = useIsHydrated();

  const {
    data: user,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["user"],
    queryFn: readCurrentUser,
    staleTime: Infinity,
  });

  /**
   * The prerendered HTML always contains the loading branch, because the query
   * has no data while the page is being generated. Reporting anything else on
   * the hydrating render is a mismatch (React #418) whenever the query resolves
   * before React commits hydration, so the loading state is held until then.
   */
  return {
    user: isHydrated ? user : undefined,
    isLoading: isHydrated ? isLoading : true,
    error: isHydrated ? error : null,
  };
}
