import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { useIsHydrated } from "@/hooks/useIsHydrated";
import { SESSION_REFRESHED_KEY, hasSignedOutHint, sessionRefreshDue, signedOutHint } from "@/lib/authHint";

/** Keeps the 30-day session rolling (see authHint.ts). Fire and forget; a failed fetch waits for the next day's, harmless against 30 days. */
function keepSessionAlive() {
  try {
    if (!sessionRefreshDue(localStorage.getItem(SESSION_REFRESHED_KEY), Date.now())) return;
    localStorage.setItem(SESSION_REFRESHED_KEY, String(Date.now()));
    void fetch("/api/auth/session").catch(() => {});
  } catch {
    // No storage (private mode, blocked): the session simply lasts its 30 days.
  }
}

/** The page view's one auth request, and none at all for a browser the server has just called signed out. */
async function readCurrentUser() {
  if (hasSignedOutHint(document.cookie)) return null;
  const user = await getCurrentUser();
  if (user) keepSessionAlive();
  else document.cookie = signedOutHint();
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
