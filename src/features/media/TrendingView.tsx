import React from "react";
import { notFound } from "next/navigation";
import Pagination from "@/components/Pagination";
import MediaCard from "@/features/media/MediaCard";
import TrendingToggle from "@/features/media/TrendingToggle";
import PersonCard from "@/features/people/PersonCard";
import { TmdbError } from "@/lib/tmdb/client";
import { getTrendingMedia, getTrendingPeople } from "@/lib/tmdb/trending";
import type { TrendingType, TrendingWindow } from "@/lib/types";
import { getTranslations } from "next-intl/server";

/** Same grid classes MediaGrid and SearchResults use. */
const GRID_CLASSES = "grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4";

/** The trending list is required data (spec §4): a TMDB 404 is notFound(),
 * anything else reaches the route's error.tsx. */
function required<T>(e: unknown): T {
  if (e instanceof TmdbError && e.status === 404) notFound();
  throw e;
}

async function TrendingView({
  type,
  window,
  page,
}: {
  type: TrendingType;
  window: TrendingWindow;
  page: number;
}) {
  const people =
    type === "person"
      ? await getTrendingPeople(window, page).catch(required<never>)
      : null;
  const media =
    type === "person"
      ? null
      : await getTrendingMedia(type, window, page).catch(required<never>);

  const totalPages = (people ?? media)!.totalPages;
  const t = await getTranslations("media.trending");
  const isEmpty = (people?.items.length ?? media?.items.length ?? 0) === 0;

  return (
    <div className="flex flex-col gap-8">
      <TrendingToggle type={type} window={window} />

      {isEmpty ? (
        <p className="py-16 text-center text-white/60">{t("empty")}</p>
      ) : (
        <>
          <div className={GRID_CLASSES}>
            {people
              ? people.items.map((person) => <PersonCard key={person.id} person={person} />)
              : media!.items.map((item) => (
                  <MediaCard key={`${item.mediaType}-${item.id}`} media={item} />
                ))}
          </div>
          <Pagination total={totalPages} />
        </>
      )}
    </div>
  );
}

export default TrendingView;
