import React from "react";
import { useTranslations } from "next-intl";
import VideoItem from "@/features/common/VideoItem";
import Heading from "@/components/Heading";
import type { Video } from "@/lib/types";

const isPlayable = (v: Video) =>
  v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser");

function VideoGrid({ videos }: { videos: Video[] }) {
  const t = useTranslations("details.videos");
  return (
    <div className="text-white w-full flex flex-col gap-4">
      <Heading as="h2">{t("heading")}</Heading>

      {videos.length === 0 ? (
        <p> {t("empty")} </p>
      ) : (
        <div className=" grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 gap-4  w-full ">
          {videos.filter(isPlayable).map((video, index) => (
            <VideoItem video={video} key={`${video.name}-${index}`} />
          ))}
        </div>
      )}
    </div>
  );
}

export default VideoGrid;
