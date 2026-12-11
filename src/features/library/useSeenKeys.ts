import { useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getSeenKeys } from "@/lib/actions/watchStatus";
import { seenQueryKey, toSeenMap, type SeenMap } from "@/lib/seenKeys";

/**
 * The signed-in user's watched/watchlist keys: one read shared by every card on the page.
 * `undefined` signed out (no request is made), when not `enabled`, and until the read has answered.
 */
export function useSeenKeys(enabled = true): SeenMap | undefined {
  const { user } = useCurrentUser();
  const { data } = useQuery({
    queryKey: seenQueryKey(user?.id ?? ""),
    queryFn: async () => toSeenMap(await getSeenKeys()),
    enabled: enabled && Boolean(user),
  });
  // A disabled query still hands back cached data, so an opted-out card must be refused here.
  return enabled && user ? data : undefined;
}
