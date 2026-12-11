import React, { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { redirect } from "next/navigation";
import { localized } from "@/i18n/server";
import Container from "@/components/Container";
import Heading from "@/components/Heading";
import { paths } from "@/app/paths";
import GenresSection from "@/features/stats/GenresSection";
import { HoursNote, HoursTile } from "@/features/stats/HoursSection";
import MonthBars from "@/features/stats/MonthBars";
import RatingHistogram from "@/features/stats/RatingHistogram";
import StatTile from "@/features/stats/StatTile";
import { GenresSkeleton, PosterRowSkeleton, TileSkeleton } from "@/features/stats/StatsSkeletons";
import TopRatedRow from "@/features/stats/TopRatedRow";
import TopSeriesSection from "@/features/stats/TopSeriesSection";
import YearSelect from "@/features/stats/YearSelect";
import { getStatsRows, getStatsYearRange } from "@/lib/actions/stats";
import { getCurrentUser } from "@/lib/queries/apiAuth";
import {
  countStats,
  formatCount,
  monthBuckets,
  parseStatsYear,
  planFetches,
  ratingHistogram,
  yearOptions,
} from "@/lib/stats";
import { getStatsDetails } from "@/lib/tmdb/statsDetails";

const TITLE = "text-3xl font-bold text-white drop-shadow-xl md:text-5xl";
const PANEL = "flex flex-col items-center gap-4 rounded-[14px] bg-surface px-6 py-16 text-center";
const BUTTON = "rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90";

/**
 * /stats. DB-only sections (tiles, ratings, months, top-rated) paint with the page; the TMDB-backed ones
 * (hours, genres, most watched series) share one capped TMDB pass and stream in their own Suspense.
 */
async function StatsView({ year: rawYear }: { year?: string | string[] }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const currentYear = new Date().getUTCFullYear();
  const year = parseStatsYear(rawYear, currentYear);
  const [rows, { oldest }] = await Promise.all([getStatsRows(year), getStatsYearRange()]);

  if (oldest === null) {
    return (
      <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
        <h1 className={TITLE}>Your stats</h1>
        <div className={PANEL}>
          <p className="text-white/80">Mark a few titles as watched and rate them to see your stats.</p>
          <Link className={BUTTON} href={paths.trending()}>
            Browse trending titles
          </Link>
        </div>
      </Container>
    );
  }

  // The current year down to the oldest with data; a valid ?year= older than that still gets its option.
  const years = yearOptions(oldest, currentYear);
  if (year !== "all" && !years.includes(year)) years.push(year);

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-2">
        <h1 className={TITLE}>Your stats</h1>
        <p className="text-sm text-muted">Based on when you marked titles as watched.</p>
        <Link
          className="self-start text-sm text-white underline-offset-4 hover:underline"
          href={paths.history({ year: year === "all" ? undefined : year })}
        >
          See your history
        </Link>
      </div>
      <YearSelect value={String(year)} years={years} currentYear={currentYear} />
    </header>
  );

  const counts = countStats(rows);
  if (counts.movies + counts.episodes + counts.seriesFinished + counts.ratings + counts.favorites === 0) {
    return (
      <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
        {header}
        <div className={PANEL}>
          <p className="text-white/80">{year === "all" ? "Nothing marked yet." : `Nothing marked in ${year}.`}</p>
          {year !== "all" && (
            <Link className={BUTTON} href={paths.stats("all")}>
              See all time
            </Link>
          )}
        </div>
      </Container>
    );
  }

  const plan = planFetches(rows);
  const hasHours = counts.movies + counts.episodes > 0;
  // One TMDB pass for hours, genres and most watched series, started now and awaited inside each Suspense.
  const details = hasHours || counts.seriesFinished > 0 ? getStatsDetails(plan) : null;
  // Each section catches its own failure; this only keeps a rejection that lands before they render from
  // being reported as unhandled.
  details?.catch(() => {});
  const months = year !== "all" && hasHours ? monthBuckets(rows) : null;
  const hasTopRated = rows.topRated.length > 0;

  return (
    <Container className="flex flex-col gap-10 pt-24 lg:pt-32">
      {header}

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {details && hasHours && (
            <Suspense fallback={<TileSkeleton />}>
              <HoursTile rows={rows} plan={plan} details={details} />
            </Suspense>
          )}
          <StatTile stat="movies" value={counts.movies} label={counts.movies === 1 ? "Movie" : "Movies"} />
          <StatTile stat="episodes" value={counts.episodes} label={counts.episodes === 1 ? "Episode" : "Episodes"} />
          <StatTile stat="series" value={counts.seriesStarted} label="Series started">
            {counts.seriesFinished > 0 && (
              <span className="text-xs text-muted">{formatCount(counts.seriesFinished)} finished</span>
            )}
          </StatTile>
          <StatTile stat="ratings" value={counts.ratings} label={counts.ratings === 1 ? "Rating" : "Ratings"} />
          <StatTile
            stat="favorites"
            value={counts.favorites}
            label={counts.favorites === 1 ? "Favorite" : "Favorites"}
          />
        </div>
        {details && hasHours && (
          <Suspense fallback={null}>
            <HoursNote rows={rows} plan={plan} details={details} />
          </Suspense>
        )}
      </div>

      {(details || counts.ratings > 0) && (
        <div className="grid gap-10 lg:grid-cols-2">
          {details && (
            <Suspense fallback={<GenresSkeleton />}>
              <GenresSection plan={plan} details={details} />
            </Suspense>
          )}
          {counts.ratings > 0 && (
            <section className="flex flex-col gap-4">
              <Heading as="h2">Your ratings</Heading>
              <RatingHistogram histogram={ratingHistogram(rows.ratings)} />
            </section>
          )}
        </div>
      )}

      {months && year !== "all" && (
        <section className="flex flex-col gap-4">
          <Heading as="h2">{`${year} month by month`}</Heading>
          <MonthBars year={year} months={months} />
        </section>
      )}

      {((details && counts.episodes > 0) || hasTopRated) && (
        <div className="grid gap-10 lg:grid-cols-2">
          {details && counts.episodes > 0 && (
            <Suspense fallback={<PosterRowSkeleton />}>
              <TopSeriesSection episodes={rows.episodes} plan={plan} details={details} />
            </Suspense>
          )}
          <TopRatedRow ratings={rows.topRated} />
        </div>
      )}
    </Container>
  );
}

export default StatsView;
