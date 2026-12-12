"use client";
import React from "react";
import { Tabs } from "@heroui/react";
import { useTranslations } from "next-intl";

/** HeroUI's English names for the overflow chevrons it renders inside a tab strip, and ours. */
const SCROLL_LABELS: Record<string, "scrollTabsPrevious" | "scrollTabsNext"> = {
  "Scroll tabs left": "scrollTabsPrevious",
  "Scroll tabs right": "scrollTabsNext",
};

/**
 * `Tabs.ListContainer`, with its scroll buttons named from `common.a11y`: HeroUI hard-codes their
 * `aria-label` and takes no prop for it, so the container's own `render` relabels them. The markup is
 * HeroUI's default (`render` gets the props and ref its `<div>` would get).
 */
export default function TabsListContainer({ children }: { children: React.ReactNode }) {
  const t = useTranslations("common.a11y");
  return (
    <Tabs.ListContainer
      render={({ children: parts, ...props }) => (
        <div {...props}>
          {React.Children.map(parts, (part) => {
            if (!React.isValidElement<{ "aria-label"?: string }>(part)) return part;
            const key = SCROLL_LABELS[part.props["aria-label"] ?? ""];
            return key ? React.cloneElement(part, { "aria-label": t(key) }) : part;
          })}
        </div>
      )}
    >
      {children}
    </Tabs.ListContainer>
  );
}
