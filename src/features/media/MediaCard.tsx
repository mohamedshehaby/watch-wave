"use client";
import React from "react";
import { Card } from "@heroui/react";
import Image from "next/image";
import { FaStar } from "react-icons/fa6";
import { useRouter } from "next/navigation";
import { paths } from "@/app/paths";
import { backdropUrl } from "@/lib/tmdb/images";
import type { MediaSummary } from "@/lib/types";
import FavoriteButton from "@/features/favorites/FavoriteButton";

export function mediaHref(media: Pick<MediaSummary, "mediaType" | "id">) {
  return media.mediaType === "movie"
    ? paths.movieDetails(media.id)
    : paths.seriesDetails(media.id);
}

function MediaCard({ media, initialIsFavorite }: { media: MediaSummary; initialIsFavorite?: boolean }) {
  const router = useRouter();
  const src = backdropUrl(media.backdropPath, "w500");

  return (
    <div onClick={() => router.push(mediaHref(media))}>
      <Card
        key={`${media.title}`}
        className="group relative h-[300px] cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        {initialIsFavorite !== undefined && (
          <div className="absolute right-2 top-2 z-20" onClick={(e) => e.stopPropagation()}>
            <FavoriteButton
              mediaType={media.mediaType}
              tmdbId={media.id}
              title={media.title}
              posterPath={media.posterPath}
              initialIsFavorite={initialIsFavorite}
              size="sm"
            />
          </div>
        )}
        <div className="w-full h-full relative">
          {src && (
            <Image
              fill
              alt={media.title}
              className="z-0 w-full h-full object-cover transition group-hover:scale-110 group-hover:brightness-90 brightness-50"
              src={src}
            />
          )}
        </div>

        <Card.Footer className="absolute bg-black/40 bottom-0 z-10 h-auto w-full overflow-hidden rounded-b-[14px] border-[#27272a] p-3 subpixel-antialiased backdrop-blur-sm backdrop-saturate-150">
          <div className="flex flex-col w-full">
            <div className="flex shrink  flex-row items-center gap-1">
              <h4 className="text-white/90 basis-10/12 truncate inline-block font-medium text-lg">
                {media.title}
              </h4>
              <span className="text-xs text-white/60 basis-2/12 cursor-pointer hover:text-white/90 transition-colors">
                {media.releaseDate.slice(0, 4)}
              </span>
            </div>
            <div className="flex grow gap-2 items-center">
              <div className="flex flex-row items-center justify-center gap-1">
                <FaStar className="text-yellow-500" size="14" />
                <p className="text-xs text-white/60 border-r pr-1 border-white/60">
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
