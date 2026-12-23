"use client";
import React, { useId } from "react";
import { Card } from "@heroui/react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { FaStar } from "react-icons/fa6";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import { backdropUrl, logoUrl } from "@/lib/tmdb/images";
import type { MediaSummary, WatchProvider } from "@/lib/types";
import FavoriteButton from "@/features/favorites/FavoriteButton";
import UserRatingBadge from "@/features/ratings/RatingBadge";
import SeenMark from "@/features/library/SeenMark";
import { useSeenKeys } from "@/features/library/useSeenKeys";
import { seenKey } from "@/lib/seenKeys";

export function mediaHref(media: Pick<MediaSummary, "mediaType" | "id">) {
  return media.mediaType === "movie"
    ? paths.movieDetails(media.id)
    : paths.seriesDetails(media.id);
}

/** Which of the user's services carry the title: up to three logos, then "+N"; one name for the whole badge. */
export function ServicesBadge({ providers }: { providers: WatchProvider[] }) {
  const t = useTranslations("common.card");
  const tCommon = useTranslations("common");
  const shown = providers.slice(0, 3);
  return (
    <span
      role="img"
      aria-label={t("onYourServices", { names: providers.map((p) => p.name).join(tCommon("listSeparator")) })}
      className="inline-flex items-center gap-1 rounded-full bg-black/70 p-1"
    >
      {shown.map((provider) => {
        const src = logoUrl(provider.logoPath, "w92");
        return src ? (
          <Image key={provider.id} width={20} height={20} alt="" className="h-5 w-5 rounded-[5px]" src={src} />
        ) : (
          <span
            key={provider.id}
            className="flex h-5 w-5 items-center justify-center rounded-[5px] bg-[#27272a] text-[10px] font-semibold text-white"
          >
            {provider.name.charAt(0)}
          </span>
        );
      })}
      {providers.length > shown.length && (
        <span className="pe-1 text-xs font-semibold text-white">+{providers.length - shown.length}</span>
      )}
    </span>
  );
}

function MediaCard({
  media,
  initialIsFavorite,
  userRating,
  refreshOnSave,
  availableOn,
  seenMark = true,
}: {
  media: MediaSummary;
  initialIsFavorite?: boolean;
  userRating?: number;
  refreshOnSave?: boolean;
  /** The user's services that carry the title (the Watchlist tab); top-right, so never with initialIsFavorite. */
  availableOn?: WatchProvider[];
  /**
   * The signed-in viewer's "Watched" / "On your watchlist" mark, top-left. The library pages pass false:
   * they already say it, and their rating badge owns that corner.
   */
  seenMark?: boolean;
}) {
  const src = backdropUrl(media.backdropPath, "w500");
  const id = useId();
  // Never beside the rating badge: both own the top-left corner.
  const seen = useSeenKeys(seenMark && userRating === undefined)?.get(seenKey(media.mediaType, media.id));
  const linkId = `${id}-link`;
  const markId = `${id}-seen`;

  return (
    // A plain <div>, not a <Link>: the favorites overlay below renders a
    // real <button>, and a <button> inside an <a> is invalid HTML and a
    // nested-interactive a11y hazard. The overlay anchor further down
    // carries all navigation instead.
    <div>
      <Card
        key={`${media.title}`}
        className="group relative h-[300px] cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        {userRating !== undefined && (
          <div className="pointer-events-none absolute start-2 top-2 z-20">
            <UserRatingBadge value={userRating} />
          </div>
        )}
        {seen && (
          <div className="pointer-events-none absolute start-2 top-2 z-20">
            <SeenMark status={seen} id={markId} />
          </div>
        )}
        {availableOn && availableOn.length > 0 && (
          <div className="pointer-events-none absolute end-2 top-2 z-20">
            <ServicesBadge providers={availableOn} />
          </div>
        )}
        {initialIsFavorite !== undefined && (
          <div className="absolute end-2 top-2 z-20">
            <FavoriteButton
              mediaType={media.mediaType}
              tmdbId={media.id}
              title={media.title}
              posterPath={media.posterPath}
              initialIsFavorite={initialIsFavorite}
              size="sm"
              refreshOnSave={refreshOnSave}
            />
          </div>
        )}
        {/*
          The card's real link: an overlay covering the whole Card so any
          click not absorbed by the favorites button (z-20, above this)
          navigates. z-[15] sits above both the image (z-0) and the footer
          (z-10) — plain z-10 would tie with the footer and could swallow
          clicks on the title/genre text depending on DOM order — while
          staying below the favorites overlay's z-20. aria-label carries the
          accessible name, since the visible title text lives in the footer,
          outside this anchor. With a seen mark the name becomes "<title>
          Watched": aria-labelledby names the link itself (its aria-label)
          and then the mark, so the aria-label attribute never changes.
        */}
        <Link
          href={mediaHref(media)}
          // Not prefetched: the target is a cached page, which Next would otherwise build in full for every
          // card in view (a grid of 20 is 20 page renders and some 250 TMDB requests).
          prefetch={false}
          aria-label={media.title}
          id={seen ? linkId : undefined}
          aria-labelledby={seen ? `${linkId} ${markId}` : undefined}
          className="absolute inset-0 z-[15] rounded-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        />
        {/* Always dark (the dark theme's --surface): without a backdrop image
            the footer's white text would sit on the light Card surface. */}
        <div className="w-full h-full relative in-[.light]:bg-[#18181b]">
          {src && (
            <Image
              fill
              alt={media.title}
              className="z-0 w-full h-full object-cover transition group-hover:scale-110 group-hover:brightness-90 group-focus-within:scale-110 group-focus-within:brightness-90 brightness-50"
              src={src}
            />
          )}
        </div>

        <Card.Footer className="absolute bg-black/40 bottom-0 z-10 h-auto w-full overflow-hidden rounded-b-[14px] border-[#27272a] p-3 subpixel-antialiased backdrop-blur-sm backdrop-saturate-150">
          <div className="flex flex-col w-full">
            <div className="flex shrink  flex-row items-center gap-1">
              <h4 dir="auto" className="text-white/90 basis-10/12 truncate inline-block font-medium text-lg">
                {media.title}
              </h4>
              <span className="text-xs text-white/60 basis-2/12 cursor-pointer hover:text-white/90 transition-colors">
                {media.releaseDate.slice(0, 4)}
              </span>
            </div>
            <div className="flex grow gap-2 items-center">
              <div className="flex flex-row items-center justify-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                <p className="text-xs text-white/60 border-e pe-1 border-white/60">
                  {media.rating.toFixed(1)}
                </p>
                {media.genres.map((genre, index) => (
                  <span
                    key={`${genre}-${index}`}
                    className="text-xs text-white/60 cursor-pointer hover:text-white/90 transition-colors"
                  >{`${genre}`}</span>
                ))}
              </div>
            </div>
          </div>
        </Card.Footer>
      </Card>
    </div>
  );
}

export default MediaCard;
