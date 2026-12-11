import React from "react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import CollectionProgress from "@/features/movies/CollectionProgress";
import type { Collection } from "@/lib/types";

function CollectionGrid({ collection }: { collection: Collection }) {
  if (collection.parts.length === 0) return null;

  return (
    <section id="collection" className="flex flex-col gap-4">
      <Heading as="h2">{collection.name}</Heading>
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {collection.parts.map((part) => (
          <MediaCard media={part} key={part.id} />
        ))}
      </div>
      {/* Below the grid: it arrives after the session and keys load, and here it moves nothing above it. */}
      <CollectionProgress ids={collection.parts.map((part) => part.id)} />
    </section>
  );
}

export default CollectionGrid;
