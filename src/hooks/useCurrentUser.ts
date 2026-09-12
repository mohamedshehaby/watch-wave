import { useQuery } from "@tanstack/react-query";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { useIsHydrated } from "@/hooks/useIsHydrated";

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
