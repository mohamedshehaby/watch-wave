import React from "react";
import Pagination from "@/components/Pagination";
import MediaCard from "@/features/media/MediaCard";
import PersonCard from "@/features/people/PersonCard";
import type { SearchHit } from "@/lib/types";

function SearchResults({
  query,
  hits,
  totalPages,
}: {
  query: string;
  hits: SearchHit[];
  totalPages: number;
}) {
  if (hits.length === 0) {
    return (
      <p className="py-16 text-center text-white/60">{`No results for “${query}”`}</p>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {hits.map((hit) =>
          hit.kind === "person" ? (
            <PersonCard person={hit} key={`person-${hit.id}`} />
          ) : (
            <MediaCard media={hit} key={`${hit.kind}-${hit.id}`} />
          ),
        )}
      </div>
      <Pagination total={totalPages} />
    </div>
  );
}

export default SearchResults;
