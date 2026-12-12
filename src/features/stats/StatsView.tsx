import React, { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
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

const TITLE = "text-3xl font-bold text-ink in-[.dark]:drop-shadow-xl md:text-5xl";
const PANEL = "flex flex-col items-center gap-4 rounded-[14px] bg-surface px-6 py-16 text-center";
const BUTTON = "rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition hover:opacity-90";

/**
 * /stats. DB-only sections (tiles, ratings, months, top-rated) paint with the page; the TMDB-backed ones
 * (hours, genres, most watched series) share one capped TMDB pass and stream in their own Suspense.
 */
async function StatsView({ year: rawYear }: { year?: string | string[] }) {
  const user = await getCurrentUser();
  if (!user) redirect(await localized(paths.auth()));

  const [t, locale] = await Promise.all([getTranslations("stats"), getLocale()]);
  const currentYear = new Date().getUTCFullYear();
  const year = parseStatsYear(rawYear, currentYear);
  const [rows, { oldest }] = await Promise.all([getStatsRows(year), getStatsYearRange()]);

  if (oldest === null) {
    return (
      <Container className="flex flex-col gap-8 pt-24 lg:pt-32">
        <h1 className={TITLE}>{t("page.title")}</h1>
        <div className={PANEL}>
          <p className="text-ink/80">{t("page.empty")}</p>
          <Link className={BUTTON} href={paths.trending()}>
            {t("browseTrending")}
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
        <h1 className={TITLE}>{t("page.title")}</h1>
        <p className="text-sm text-muted">{t("basis")}</p>
        <Link
          className="self-start text-sm text-ink underline-offset-4 hover:underline"
          href={paths.history({ year: year === "all" ? undefined : year })}
        >
          {t("page.seeHistory")}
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
          <p className="text-ink/80">
            {year === "all" ? t("page.nothingYet") : t("nothingInYear", { year: String(year) })}
          </p>
          {year !== "all" && (
            <Link className={BUTTON} href={paths.stats("all")}>
              {t("seeAllTime")}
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
          <StatTile stat="movies" value={counts.movies} label={t("tiles.movies", { count: counts.movies })} />
          <StatTile stat="episodes" value={counts.episodes} label={t("tiles.episodes", { count: counts.episodes })} />
          <StatTile stat="series" value={counts.seriesStarted} label={t("tiles.seriesStarted")}>
            {counts.seriesFinished > 0 && (
              <span className="text-xs text-muted">
                {t("tiles.seriesFinished", { formatted: formatCount(counts.seriesFinished, locale) })}
              </span>
            )}
          </StatTile>
          <StatTile stat="ratings" value={counts.ratings} label={t("tiles.ratings", { count: counts.ratings })} />
          <StatTile
            stat="favorites"
            value={counts.favorites}
            label={t("tiles.favorites", { count: counts.favorites })}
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
              <Heading as="h2">{t("page.yourRatings")}</Heading>
              <RatingHistogram histogram={ratingHistogram(rows.ratings)} />
            </section>
          )}
        </div>
      )}

      {months && year !== "all" && (
        <section className="flex flex-col gap-4">
          <Heading as="h2">{t("page.monthByMonth", { year: String(year) })}</Heading>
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
