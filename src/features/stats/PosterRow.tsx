import React from "react";
import { Link } from "@/i18n/navigation";
import UserRatingBadge from "@/features/ratings/RatingBadge";
import { posterUrl } from "@/lib/tmdb/images";

export type PosterItem = {
  key: string;
  href: string;
  title: string;
  posterPath: string | null;
  caption?: string;
  rating?: number;
};

/** A row of small poster links. Not MediaCard: that renders backdrops, and rating rows only store a poster. */
export default function PosterRow({ items }: { items: PosterItem[] }) {
  return (
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6">
      {items.map((item) => {
        const src = posterUrl(item.posterPath, "w342");
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              className="flex flex-col gap-1 rounded-[10px] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-surface">
                {src && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" src={src} className="size-full object-cover" />
                )}
                {item.rating !== undefined && (
                  <div className="absolute start-1.5 top-1.5">
                    <UserRatingBadge value={item.rating} />
                  </div>
                )}
              </div>
              {/* A stored or TMDB title can be in the other language: it sets its own direction. */}
              <span dir="auto" className="truncate text-sm text-white">
                {item.title}
              </span>
              {item.caption && <span className="text-xs text-muted">{item.caption}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
