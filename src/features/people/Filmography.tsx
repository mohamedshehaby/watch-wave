"use client";
import React, { useId, useState } from "react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import { FILMOGRAPHY_INITIAL, type Filmography as FilmographyData, type FilmographyCredit } from "@/lib/types";

function Section({ title, items }: { title: string; items: FilmographyCredit[] }) {
  const [showAll, setShowAll] = useState(false);
  const gridId = useId();
  if (items.length === 0) return null;
  const visible = showAll ? items : items.slice(0, FILMOGRAPHY_INITIAL);
  const canToggle = items.length > FILMOGRAPHY_INITIAL;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Heading as="h2">{`${title} (${items.length})`}</Heading>
        {canToggle && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            aria-controls={gridId}
            className="text-sm text-white/60 underline-offset-4 transition-colors hover:text-white/90 hover:underline"
          >
            {showAll ? "Show less" : `Show all ${items.length}`}
          </button>
        )}
      </div>
      <div id={gridId} className="grid grid-cols-1 sm:grid-cols-2  lg:grid-cols-4 gap-x-4 gap-y-4 ">
        {visible.map((item) => (
          <MediaCard media={item} key={`${item.mediaType}-${item.id}`} />
        ))}
      </div>
    </section>
  );
}

function Filmography({ filmography }: { filmography: FilmographyData }) {
  if (filmography.movies.length === 0 && filmography.series.length === 0) return null;
  return (
    <>
      <Section title="Movies" items={filmography.movies} />
      <Section title="Series" items={filmography.series} />
    </>
  );
}

export default Filmography;
