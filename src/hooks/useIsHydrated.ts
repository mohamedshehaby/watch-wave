import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};

/**
 * False during SSR and on the first client render, true afterwards. React reads
 * `getServerSnapshot` for both the prerender and the hydrating render, so the
 * two can never disagree — which is what keeps a client-only value (a session,
 * a localStorage read) from causing a React #418 hydration mismatch.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}
