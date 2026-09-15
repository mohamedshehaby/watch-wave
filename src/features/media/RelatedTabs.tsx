"use client";
import React from "react";
import { Tabs } from "@heroui/react";
import Heading from "@/components/Heading";
import MediaCard from "@/features/media/MediaCard";
import type { MediaSummary, MediaType } from "@/lib/types";

/** Same grid classes MediaGrid uses, and the same card count its default
 * `displayCount` gave the "Similar Movies" row this component replaces. */
const GRID_CLASSES = "grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4";
const RELATED_LIMIT = 4;

function RelatedGrid({ items }: { items: MediaSummary[] }) {
  return (
    <div className={GRID_CLASSES}>
      {items.slice(0, RELATED_LIMIT).map((media) => (
        <MediaCard key={`${media.mediaType}-${media.id}`} media={media} />
      ))}
    </div>
  );
}

/** Heading used when only one of the two lists has items and the tab strip
 * would be a one-item menu. Keeps the wording the page had before tabs. */
function soloTitle(mediaType: MediaType, kind: "similar" | "recommended") {
  const noun = mediaType === "movie" ? "Movies" : "Tv Shows";
  return kind === "similar" ? `Similar ${noun}` : `Recommended ${noun}`;
}

function SoloSection({ title, items }: { title: string; items: MediaSummary[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Heading as="h2">{title}</Heading>
      <RelatedGrid items={items} />
    </div>
  );
}

function RelatedTabs({
  mediaType,
  similar,
  recommended,
}: {
  mediaType: MediaType;
  similar: MediaSummary[];
  recommended: MediaSummary[];
}) {
  const hasSimilar = similar.length > 0;
  const hasRecommended = recommended.length > 0;

  if (!hasSimilar && !hasRecommended) return null;
  if (!hasRecommended) {
    return <SoloSection title={soloTitle(mediaType, "similar")} items={similar} />;
  }
  if (!hasSimilar) {
    return <SoloSection title={soloTitle(mediaType, "recommended")} items={recommended} />;
  }

  return (
    <Tabs defaultSelectedKey="similar">
      <Tabs.ListContainer>
        <Tabs.List aria-label="Related titles">
          <Tabs.Tab id="similar">
            Similar
            <Tabs.Indicator />
          </Tabs.Tab>
          <Tabs.Tab id="recommended">
            Recommended
            <Tabs.Indicator />
          </Tabs.Tab>
        </Tabs.List>
      </Tabs.ListContainer>
      <Tabs.Panel className="pt-4" id="similar">
        <RelatedGrid items={similar} />
      </Tabs.Panel>
      <Tabs.Panel className="pt-4" id="recommended">
        <RelatedGrid items={recommended} />
      </Tabs.Panel>
    </Tabs>
  );
}

export default RelatedTabs;
