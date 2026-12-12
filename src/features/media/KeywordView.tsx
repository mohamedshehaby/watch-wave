import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverMovies, discoverTvShows } from "@/lib/tmdb/discover";
import { getKeyword } from "@/lib/tmdb/keywords";
import type { MediaType } from "@/lib/types";
import { getTranslations } from "next-intl/server";

async function KeywordView({
  keywordId,
  mediaType,
  page,
}: {
  keywordId: number;
  mediaType: MediaType;
  page: number;
}) {
  const keyword = await getKeyword(keywordId).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const t = await getTranslations("media.keyword");

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      {/* TMDB keyword names are lowercase ("superhero"); `capitalize` titles them
          without mutating the data. Heading only implements as="h2", so this is a raw h1.
          Keywords are mostly English in every language, hence the <bdi>. */}
      <h1 className="text-3xl font-bold text-ink capitalize in-[.dark]:drop-shadow-xl md:text-5xl">
        {t.rich(mediaType === "movie" ? "moviesHeading" : "seriesHeading", {
          keyword: keyword.name,
          bdi: (chunks) => <bdi>{chunks}</bdi>,
        })}
      </h1>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={keyword.name}
          hideTitle
          fetchItems={() =>
            mediaType === "movie"
              ? discoverMovies({ keywordId, page })
              : discoverTvShows({ keywordId, page })
          }
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default KeywordView;
