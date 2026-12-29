import React from "react";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import LibraryToolbar from "@/features/library/LibraryToolbar";
import FavoritesGrid from "@/features/favorites/FavoritesGrid";
import { paths } from "@/app/paths";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import { getLibraryCounts } from "@/lib/actions/account";
import { getFavorites } from "@/lib/actions/favorites";
import { getRatingMap } from "@/lib/actions/ratings";
import { isFiltered, type LibraryFind } from "@/lib/libraryFind";

async function FavoritesView({ find = {} }: { find?: LibraryFind }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [favorites, ratingMap, t] = await Promise.all([
    getFavorites(undefined, find, await getLocale()),
    getRatingMap(),
    getTranslations("details.favorites"),
  ]);
  // Only a search that found nothing has to ask whether there is anything to search.
  const noMatches =
    favorites.length === 0 && isFiltered(find) && (await getLibraryCounts()).favorites > 0;

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      {/* The page's title. Heading only draws an h2; these are its classes, so it looks the same. */}
      <h1 className="text-ink  text-md md:text-xl lg:text-2xl font-semibold">{t("heading")}</h1>
      {(favorites.length > 0 || noMatches) && (
        <LibraryToolbar target={{ page: "favorites" }} find={find} matches={favorites.length} />
      )}
      {!noMatches && <FavoritesGrid favorites={favorites} ratingMap={ratingMap} />}
    </Container>
  );
}

export default FavoritesView;
