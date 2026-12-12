import { useLocale, useTranslations } from "next-intl";
import React from "react";
import { formatDate, formatRuntime } from "@/lib/utils";
import type { MovieDetails } from "@/lib/types";

function MovieFacts({
  movie,
  certification,
  links,
}: {
  movie: MovieDetails;
  /** Filled by MovieDetailsView with a <Suspense>-wrapped <CertificationBadge>. */
  certification?: React.ReactNode;
  /** Filled by MovieDetailsView with a <Suspense>-wrapped <ExternalLinks>. */
  links?: React.ReactNode;
}) {
  const locale = useLocale();
  const t = useTranslations("details.facts");
  const release = formatDate(movie.releaseDate, locale);
  const runtime = formatRuntime(movie.runtime, locale);

  if (!release && !runtime && !movie.tagline && !movie.collection && !certification && !links) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      {(release || runtime || certification) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
          {release && <span>{release}</span>}
          {runtime && <span>{runtime}</span>}
          {certification}
        </div>
      )}
      {movie.tagline && <p dir="auto" className="italic text-white/50">{movie.tagline}</p>}
      {movie.collection && (
        <a
          href="#collection"
          className="w-fit text-sm text-white/60 underline-offset-4 transition-colors hover:text-white/90 hover:underline"
        >
          {t.rich("partOf", { name: movie.collection.name, bdi: (chunks) => <bdi>{chunks}</bdi> })}
        </a>
      )}
      {links}
    </section>
  );
}

export default MovieFacts;
