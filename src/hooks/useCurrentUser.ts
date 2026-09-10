import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { getCurrentUser } from "@/lib/queries/apiAuth";

const subscribeToNothing = () => () => {};

/**
 * False during SSR and on the first client render, true afterwards. React reads
 * `getServerSnapshot` for both the prerender and the hydrating render, so the
 * two can never disagree.
 */
function useIsHydrated() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

export function useCurrentUser() {
  const isHydrated = useIsHydrated();

  const {
    data: user,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["user"],
    queryFn: () => {
      return getCurrentUser();
    },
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
