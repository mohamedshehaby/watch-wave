import React from "react";
import { useLocale } from "next-intl";
import { formatCount } from "@/lib/stats";

/**
 * One headline number. Plain markup like AccountView's counts: HeroUI's dot-notation parts are client
 * exports and cannot be used from a Server Component. `data-stat`/`data-value` are what the signed-in
 * harness reads.
 */
export default function StatTile({
  stat,
  value,
  label,
  display,
  estimated,
  children,
}: {
  stat: string;
  value: number;
  label: string;
  display?: React.ReactNode;
  estimated?: boolean;
  children?: React.ReactNode;
}) {
  const locale = useLocale();
  return (
    <div
      className="flex flex-col gap-0.5 rounded-[14px] bg-surface p-4"
      data-stat={stat}
      data-value={value}
      data-estimated={estimated || undefined}
    >
      <div className="flex items-baseline text-2xl font-semibold tabular-nums text-white">
        {display ?? formatCount(value, locale)}
      </div>
      <span className="text-sm text-muted">{label}</span>
      {children}
    </div>
  );
}
