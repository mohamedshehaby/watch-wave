import React from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import PosterRow, { type PosterItem } from "@/features/stats/PosterRow";
import StatTile from "@/features/stats/StatTile";
import { getPublicProfile } from "@/lib/queries/publicProfile";

type Row = { mediaType: string; tmdbId: number; title: string; posterPath: string | null };

const href = (r: Row) => (r.mediaType === "movie" ? paths.movieDetails(r.tmdbId) : paths.seriesDetails(r.tmdbId));
const item = (r: Row): PosterItem => ({ key: `${r.mediaType}:${r.tmdbId}`, href: href(r), title: r.title, posterPath: r.posterPath });

/**
 * A user's public profile, for anyone with the link, signed in or not: the name, four counts, the top-rated
 * and the recently watched titles, all from the database's stored snapshots (no TMDB call). Only the owner
 * also gets a line pointing to where it is turned off.
 */
async function PublicProfileView({ token }: { token: string }) {
  // null for a malformed, unknown or revoked token: all the same 404.
  const profile = await getPublicProfile(token);
  if (!profile) notFound();
  const t = await getTranslations("account.publicPage");
  const { counts, topRated, recent } = profile;
  const empty = Object.values(counts).every((n) => n === 0) && topRated.length === 0 && recent.length === 0;

  return (
    <Container className="flex flex-col gap-10 pt-24 lg:pt-32">
      <div className="flex flex-col gap-2">
        <h1 className="break-words text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl">
          {t.rich("heading", { name: profile.name, bdi: (chunks) => <bdi>{chunks}</bdi> })}
        </h1>
        {profile.isOwner && (
          <p className="text-sm text-muted">
            {t.rich("ownerNote", {
              link: (chunks) => (
                <Link href={paths.profiles("public-profile")} className="text-ink underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </div>

      {empty ? (
        <p className="py-16 text-center text-ink/60">{t("empty")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile stat="movies" value={counts.movies} label={t("tiles.movies", { count: counts.movies })} />
            <StatTile stat="series" value={counts.series} label={t("tiles.series", { count: counts.series })} />
            <StatTile stat="episodes" value={counts.episodes} label={t("tiles.episodes", { count: counts.episodes })} />
            <StatTile stat="ratings" value={counts.ratings} label={t("tiles.ratings", { count: counts.ratings })} />
          </div>
          {topRated.length > 0 && (
            <section className="flex flex-col gap-4" data-profile-section="top-rated">
              <Heading as="h2">{t("topRated")}</Heading>
              <PosterRow
                items={topRated.map((r) => ({
                  ...item(r),
                  rating: r.value,
                  ratingLabel: t("rating", { value: r.value }),
                }))}
              />
            </section>
          )}
          {recent.length > 0 && (
            <section className="flex flex-col gap-4" data-profile-section="recent">
              <Heading as="h2">{t("recent")}</Heading>
              <PosterRow items={recent.map(item)} />
            </section>
          )}
        </>
      )}
      <p className="text-sm text-muted">{t("footer")}</p>
    </Container>
  );
}

export default PublicProfileView;
