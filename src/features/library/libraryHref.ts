import { paths } from "@/app/paths";
import type { LibraryFind } from "@/lib/libraryFind";
import type { WatchlistTab } from "@/lib/types";

/** The page a LibraryToolbar sits on, with the params it must keep. Plain data: it crosses to the client. */
export type LibraryTarget =
  | { page: "watchlist"; tab: WatchlistTab; services?: "mine" }
  | { page: "favorites" }
  | { page: "list"; id: string };

/** That page with `find` applied, on page 1 unless told otherwise. */
export function libraryHref(target: LibraryTarget, find: LibraryFind, page?: number): string {
  switch (target.page) {
    case "watchlist":
      return paths.watchlist(target.tab, page, { services: target.services, ...find });
    case "favorites":
      return paths.favorites(find);
    case "list":
      return paths.list(target.id, page, find);
  }
}
