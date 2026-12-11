"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Tabs } from "@heroui/react";
import { paths } from "@/app/paths";
import {
  TRENDING_TYPE_LABELS,
  TRENDING_TYPES,
  TRENDING_WINDOW_LABELS,
  TRENDING_WINDOWS,
  type TrendingType,
  type TrendingWindow,
} from "@/lib/types";

/**
 * Two URL-driven tab strips. Neither holds state: the selected key always
 * comes from the props the server read out of the URL, and a selection pushes
 * a new URL (dropping `page`, since page 3 of "movies today" is meaningless
 * for "people this week").
 */
function TrendingToggle({ type, window }: { type: TrendingType; window: TrendingWindow }) {
  const router = useRouter();

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Tabs
        selectedKey={type}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type: key as TrendingType, window }))
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Trending media type">
            {TRENDING_TYPES.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {TRENDING_TYPE_LABELS[option]}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      <Tabs
        selectedKey={window}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type, window: key as TrendingWindow }))
        }
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Trending time window">
            {TRENDING_WINDOWS.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {TRENDING_WINDOW_LABELS[option]}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>
    </div>
  );
}

export default TrendingToggle;
