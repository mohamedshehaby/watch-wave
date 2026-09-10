"use client";
import React from "react";
import { Card } from "@heroui/react";
import Image from "next/image";
import { FaStar } from "react-icons/fa6";
import { Media } from "@/lib/types";
import { useRouter } from "next/navigation";
import { paths } from "@/app/paths";

function MediaCard({
  media,
  type,
}: {
  media: Media;
  type: "movie" | "series";
}) {
  const router = useRouter();

  return (
    <div
      onClick={() => {
        router.push(
          type === "movie"
            ? paths.movieDetails(`${media.id}`)
            : paths.seriesDetails(`${media.id}`),
        );
      }}
    >
      <Card
        key={`${media.title}`}
        className=" group h-[300px]  cursor-pointer gap-0 overflow-hidden rounded-[14px] p-0 text-foreground shadow-nextui-md"
      >
        <div className="w-full h-full relative">
          <Image
            fill
            // removeWrapper
            alt={media.title}
            className="z-0 w-full h-full object-cover transition group-hover:scale-110 group-hover:brightness-90 brightness-50"
            src={`https://image.tmdb.org/t/p/w500${media.backdropPath}`}
          />
        </div>

        {/* v2's `isFooterBlurred` is now explicit backdrop utilities. */}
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
