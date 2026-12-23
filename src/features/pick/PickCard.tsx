"use client";
import { useLocale, useTranslations } from "next-intl";
import React from "react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { FaShuffle, FaStar } from "react-icons/fa6";
import StatusControls from "@/features/library/StatusControls";
import { ServicesBadge, mediaHref } from "@/features/media/MediaCard";
import { firstPick, nextPick, otherPicks, pickKey, type PickState, type PickTitle } from "@/lib/pick";
import { backdropUrl, posterUrl } from "@/lib/tmdb/images";
import { cn, formatRuntime } from "@/lib/utils";

/** One shuffle's place in memory: Back from "View details" brings back the same shuffle, a new visit a new one. */
const placeKey = (titles: PickTitle[]) => ["pick", titles.map(pickKey)];

/** The current picture over the next one's, which loads unseen so that it is there when "Pick another" needs it. */
function Pictures({ current, next, sizes }: { current: string | null; next: string | null; sizes: string }) {
  return Array.from(new Set([current, next])).map(
    (src) =>
      src && (
        <Image key={src} fill sizes={sizes} alt="" className={cn("object-cover", src !== current && "opacity-0")} src={src} />
      ),
  );
}

const posterOf = (title: PickTitle) => posterUrl(title.posterPath, "w500");
const wideOf = (title: PickTitle) => backdropUrl(title.backdropPath, "w780") ?? posterOf(title);

/**
 * The suggestion and "Pick another". The server sends every match, already shuffled, so the first render is the
 * same on both sides and picking needs no request. `empty` shows when there was nothing to pick from.
 */
function PickCard({ titles, empty }: { titles: PickTitle[]; empty: React.ReactNode }) {
  const locale = useLocale();
  const t = useTranslations("pick.client.card");
  const queryClient = useQueryClient();
  const [state, setState] = React.useState<PickState>(
    () => queryClient.getQueryData<PickState>(placeKey(titles)) ?? firstPick(titles),
  );
  const [announced, setAnnounced] = React.useState(false);
  React.useEffect(() => {
    queryClient.setQueryData(placeKey(titles), state);
  }, [queryClient, titles, state]);

  const { current } = state;
  if (!current) return empty;

  const isOnly = otherPicks(current, titles).length === 0;
  const next = nextPick(state, titles).current ?? current;
  const length = formatRuntime(current.runtime, locale);
  const facts = [
    current.mediaType === "movie" ? t("movie") : t("series"),
    current.year,
    length && (current.mediaType === "movie" ? length : t("perEpisode", { runtime: length })),
  ].filter(Boolean);

  return (
    <section
      aria-label={t("label")}
      data-pick={pickKey(current)}
      className="flex flex-col overflow-hidden rounded-[14px] bg-surface-secondary/40 md:min-h-[450px] md:flex-row"
    >
      {/* One of the two is display: none, and its lazy pictures are never fetched. */}
      <div className="relative aspect-video w-full shrink-0 bg-surface-secondary md:hidden">
        <Pictures current={wideOf(current)} next={wideOf(next)} sizes="100vw" />
      </div>
      <div className="relative hidden w-[300px] shrink-0 bg-surface-secondary md:block">
        <Pictures current={posterOf(current)} next={posterOf(next)} sizes="300px" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-8">
        <h2 className="text-2xl font-semibold text-ink [overflow-wrap:anywhere] md:text-4xl" dir="auto">{current.title}</h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink/70">
          <span>{facts.join(" · ")}</span>
          {current.rating > 0 && (
            <span className="inline-flex items-center gap-1">
              <FaStar aria-hidden className="text-star" />
              <span className="sr-only">{`${t("tmdbRating")} `}</span>
              {current.rating.toFixed(1)}
            </span>
          )}
          {!!current.yours?.length && <ServicesBadge providers={current.yours} />}
        </div>
        {current.genres.length > 0 && <p className="text-sm text-ink/60">{current.genres.join(t("listSeparator"))}</p>}
        {current.overview && <p className="max-w-prose text-ink/80" dir="auto">{current.overview}</p>}

        {/* Under the picture on a phone and at the card's foot from md, so it stays put as the text changes. */}
        <div className="order-first flex flex-wrap items-center gap-3 md:order-last md:mt-auto">
          {/* aria-disabled, not disabled (nor gone): it may be what has the focus when the last match comes up. */}
          <button
            type="button"
            className="button button--primary"
            aria-disabled={isOnly || undefined}
            onClick={() => {
              if (isOnly) return;
              setState((s) => nextPick(s, titles));
              setAnnounced(true);
            }}
          >
            <FaShuffle aria-hidden />
            {t("another")}
          </button>
          <Link prefetch={false} className="button button--tertiary" href={mediaHref(current)}>
            {t("details")}
          </Link>
          {/* StatusControls is styled for a hero picture (translucent black, white icon). On the light card that is a
              mid grey on which the red "on your watchlist" icon disappears, so the buttons go solid dark there. */}
          <div className="contents in-[.light]:[&>button]:bg-[#18181b] in-[.light]:[&>button]:hover:bg-black">
            <StatusControls
              key={pickKey(current)}
              mediaType={current.mediaType}
              tmdbId={current.id}
              title={current.title}
              posterPath={current.posterPath}
              initialStatus="watchlist"
            />
          </div>
          {isOnly && <p className="text-sm text-ink/60">{t("onlyOne")}</p>}
        </div>
      </div>
      <p aria-live="polite" className="sr-only">
        {announced && t("announcement", { title: current.title, facts: facts.join(t("listSeparator")) })}
      </p>
    </section>
  );
}

export default PickCard;
