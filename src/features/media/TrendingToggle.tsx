"use client";
import React from "react";
import { useRouter } from "@/i18n/navigation";
import { Tabs } from "@heroui/react";
import TabsListContainer from "@/components/TabsListContainer";
import { useTranslations } from "next-intl";
import { paths } from "@/app/paths";
import {
  TRENDING_TYPES,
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
  const t = useTranslations("media.client.trending");

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Tabs
        selectedKey={type}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type: key as TrendingType, window }))
        }
      >
        <TabsListContainer>
          <Tabs.List aria-label={t("typeLabel")}>
            {TRENDING_TYPES.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {t(`types.${option}`)}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </TabsListContainer>
      </Tabs>

      <Tabs
        selectedKey={window}
        onSelectionChange={(key) =>
          router.push(paths.trending({ type, window: key as TrendingWindow }))
        }
      >
        <TabsListContainer>
          <Tabs.List aria-label={t("windowLabel")}>
            {TRENDING_WINDOWS.map((option) => (
              <Tabs.Tab key={option} id={option}>
                {t(`windows.${option}`)}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </TabsListContainer>
      </Tabs>
    </div>
  );
}

export default TrendingToggle;
