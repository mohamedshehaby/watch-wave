import React, { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import Container from "@/components/Container";
import ListSkeleton from "@/components/ListSkeleton";
import MediaGrid from "@/features/media/MediaGrid";
import { TmdbError } from "@/lib/tmdb/client";
import { discoverTvShows } from "@/lib/tmdb/discover";
import { logoUrl } from "@/lib/tmdb/images";
import { getNetwork } from "@/lib/tmdb/networks";

async function NetworkView({ networkId, page }: { networkId: number; page: number }) {
  const network = await getNetwork(networkId).catch((e: unknown) => {
    if (e instanceof TmdbError && e.status === 404) notFound();
    throw e;
  });

  const t = await getTranslations("series");
  const heading = t("meta.networkTitle", { name: network.name });
  const src = logoUrl(network.logoPath, "w185");

  return (
    <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
      <div className="flex items-center gap-4">
        {src && (
          <Image
            width={120}
            height={40}
            alt={network.name}
            className="h-8 w-auto object-contain md:h-10"
            src={src}
          />
        )}
        <h1 className="text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">
          {t.rich("network.heading", { name: network.name, bdi: (chunks) => <bdi>{chunks}</bdi> })}
        </h1>
      </div>
      <Suspense fallback={<ListSkeleton itemsNumber={20} />}>
        <MediaGrid
          title={heading}
          hideTitle
          fetchItems={() => discoverTvShows({ networkId, page })}
          displayCount={21}
          showPagination
        />
      </Suspense>
    </Container>
  );
}

export default NetworkView;
