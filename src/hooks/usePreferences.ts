import { useQuery } from "@tanstack/react-query";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getPreferences } from "@/lib/actions/preferences";
import { preferencesQueryKey, type Preferences } from "@/lib/preferences";

/** The signed-in user's preferences: `undefined` signed out (no request is made) and until the read has answered. */
export function usePreferences(): Preferences | undefined {
  const { user } = useCurrentUser();
  const { data } = useQuery({
    queryKey: preferencesQueryKey(user?.id ?? ""),
    queryFn: () => getPreferences(),
    enabled: Boolean(user),
  });
  // A disabled query still hands back cached data.
  return user ? data : undefined;
}
