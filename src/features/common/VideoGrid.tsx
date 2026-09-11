import React from "react";
import VideoItem from "@/features/common/VideoItem";
import Heading from "@/components/Heading";
import type { Video } from "@/lib/types/common";

const isPlayable = (v: Video) =>
  v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser");

function VideoGrid({ videos }: { videos: Video[] }) {
  return (
    <div className="text-white w-full flex flex-col gap-4">
      <Heading as="h2">Trailers</Heading>

      {videos.length === 0 ? (
        <p> No trailers available </p>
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
